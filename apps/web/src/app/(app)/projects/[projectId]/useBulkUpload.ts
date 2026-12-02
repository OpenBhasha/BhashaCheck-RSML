import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { errorMessage } from "@/components/forms";
import { ApiError } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { addFiles, type BulkRow, checkTranscript, type Slot, withoutFile } from "@/lib/bulkPairing";
import { queryKeys } from "@/lib/queries";
import { audioContentType, putFile } from "@/lib/upload";

const PARALLEL_ROWS = 3;
const MAX_TASK_NAME_CHARS = 200;

export type BulkUpload = {
  rows: BulkRow[];
  ignored: string[];
  running: boolean;
  add: (files: readonly File[], slot?: Slot) => void;
  removeRow: (key: string) => void;
  removeFile: (key: string, file: File) => void;
  setNoTranscript: (key: string, noTranscript: boolean) => void;
  allowDuplicate: (key: string) => void;
  upload: () => Promise<void>;
  clearFinished: () => void;
};

export function useBulkUpload(projectId: string): BulkUpload {
  const api = useApi();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [running]);

  function patch(key: string, change: Partial<BulkRow>): void {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }

  function check(file: File): void {
    void checkTranscript(file).then((result) =>
      setRows((current) =>
        current.map((row) => (row.transcripts[0] === file ? { ...row, check: result } : row)),
      ),
    );
  }

  async function uploadAudio(row: BulkRow, audio: File): Promise<string> {
    const contentType = audioContentType(audio);
    if (!contentType) throw new Error("This isn't an audio file BhashaCheck accepts");
    patch(row.key, { state: "uploading", progress: 0, error: null });
    const target = await tasksApi.uploadTarget(api, projectId, {
      fileName: audio.name,
      contentType,
      sizeBytes: audio.size,
    });
    let shownPercent = 0;
    await putFile(target.uploadUrl, audio, target.headers, (fraction) => {
      const percent = Math.floor(fraction * 100);
      if (percent === shownPercent) return;
      shownPercent = percent;
      patch(row.key, { progress: fraction });
    });
    patch(row.key, { storageKey: target.storageKey });
    return target.storageKey;
  }

  async function runRow(row: BulkRow): Promise<void> {
    const [audio] = row.audio;
    if (!audio) return;
    const transcriptFile = row.noTranscript ? undefined : row.transcripts[0];
    let storageKey = row.storageKey;
    try {
      storageKey ??= await uploadAudio(row, audio);
      patch(row.key, { state: "creating", progress: 1, error: null });
      const transcript = transcriptFile
        ? { fileName: transcriptFile.name, text: await transcriptFile.text() }
        : undefined;
      const created = await tasksApi.create(api, projectId, {
        storageKey,
        originalName: audio.name,
        name: row.name.slice(0, MAX_TASK_NAME_CHARS),
        ...(transcript ? { transcript } : {}),
      });
      patch(row.key, { state: "done", warnings: created.transcript?.warnings ?? [] });
    } catch (error) {
      if (error instanceof ApiError && error.code === "CONFLICT" && storageKey) {
        patch(row.key, { state: "done", warnings: ["This recording had already been added"] });
        return;
      }
      patch(row.key, { state: "failed", error: errorMessage(error) });
    }
  }

  return {
    rows,
    ignored,
    running,

    add: (files, slot) => {
      const next = addFiles(rows, files, slot ?? null);
      setRows(next.rows);
      setIgnored(next.ignored);
      const added = new Set(files);
      for (const row of next.rows) {
        const [first] = row.transcripts;
        if (first && added.has(first) && row.transcripts.length === 1) check(first);
      }
    },

    removeRow: (key) => setRows((current) => current.filter((row) => row.key !== key)),

    removeFile: (key, file) => {
      const row = rows.find((candidate) => candidate.key === key);
      if (!row) return;
      const next = withoutFile(row, file);
      setRows((current) => current.map((candidate) => (candidate.key === key ? next : candidate)));
      const [remaining] = next.transcripts;
      if (remaining && next.transcripts.length === 1) check(remaining);
    },

    setNoTranscript: (key, noTranscript) => patch(key, { noTranscript }),

    allowDuplicate: (key) => patch(key, { allowDuplicate: true }),

    upload: async () => {
      const queue = rows.filter((row) => row.state !== "done");
      let next = 0;
      const worker = async (): Promise<void> => {
        for (let row = queue[next++]; row; row = queue[next++]) await runRow(row);
      };
      setRunning(true);
      try {
        await Promise.all(Array.from({ length: Math.min(PARALLEL_ROWS, queue.length) }, worker));
      } finally {
        setRunning(false);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
        ]);
      }
    },

    clearFinished: () => setRows((current) => current.filter((row) => row.state !== "done")),
  };
}
