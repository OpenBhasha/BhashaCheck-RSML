"use client";

import { type DragEvent, useMemo, useRef, useState } from "react";
import {
  ACCEPTED_TRANSCRIPTS,
  type BulkRow,
  type FileKind,
  issuesOf,
  MAX_BULK_ROWS,
  type RowIssue,
} from "@/lib/bulkPairing";
import { droppedFiles } from "@/lib/droppedFiles";
import { useProjectTasks } from "@/lib/queries";
import { ACCEPTED_AUDIO } from "@/lib/upload";
import { BulkUploadRow } from "./bulkUploadRow";
import { useBulkUpload } from "./useBulkUpload";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function summaryOf(rows: readonly BulkRow[], blocked: number): string {
  if (rows.length > MAX_BULK_ROWS) {
    return `At most ${MAX_BULK_ROWS} recordings per batch; remove ${rows.length - MAX_BULK_ROWS}`;
  }
  const done = rows.filter((row) => row.state === "done").length;
  const failed = rows.filter((row) => row.state === "failed").length;
  const parts = [done > 0 ? `${done} added` : "", failed > 0 ? `${failed} failed` : ""];
  if (blocked > 0)
    parts.push(`${plural(blocked, "row")} need${blocked === 1 ? "s" : ""} attention`);
  return parts.filter(Boolean).join(" · ") || "Everything is ready";
}

export function UploadPanel({ projectId }: { projectId: string }) {
  const bulk = useBulkUpload(projectId);
  const tasks = useProjectTasks(projectId);
  const pickAll = useRef<HTMLInputElement>(null);
  const pickAudio = useRef<HTMLInputElement>(null);
  const pickTranscript = useRef<HTMLInputElement>(null);
  const slotKey = useRef<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const existingNames = useMemo(
    () => new Set((tasks.data?.tasks ?? []).map((task) => task.name.toLowerCase())),
    [tasks.data],
  );
  const issues = new Map<string, RowIssue[]>(
    bulk.rows.map((row) => [row.key, row.state === "done" ? [] : issuesOf(row, existingNames)]),
  );
  const pending = bulk.rows.filter((row) => row.state !== "done");
  const blocked = pending.filter((row) => (issues.get(row.key) ?? []).length > 0).length;
  const failed = pending.some((row) => row.state === "failed");
  const canUpload =
    !bulk.running && pending.length > 0 && blocked === 0 && bulk.rows.length <= MAX_BULK_ROWS;

  function pick(key: string, kind: FileKind): void {
    slotKey.current = key;
    (kind === "audio" ? pickAudio : pickTranscript).current?.click();
  }

  function onSlotFiles(kind: FileKind, files: File[]): void {
    const key = slotKey.current;
    slotKey.current = null;
    if (key && files.length > 0) bulk.add(files, { key, kind });
  }

  function onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragOver(false);
    if (bulk.running) return;
    void droppedFiles(event.dataTransfer).then((files) => bulk.add(files));
  }

  return (
    <div className="panel mb-3">
      <div
        className={`dropzone${dragOver ? " dragover" : ""}`}
        role="button"
        tabIndex={0}
        aria-disabled={bulk.running}
        onClick={() => pickAll.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") pickAll.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <i className="bi bi-cloud-arrow-up" aria-hidden="true" />
        <div className="dz-title">Drop recordings and their transcripts, or click to choose</div>
        <div className="dz-sub">
          Files with the same name are paired (lecture_01.wav + lecture_01.rsml) · folders work too
          · audio: wav, mp3, m4a, flac, ogg, opus, webm · transcripts: .rsml, .srt
        </div>
      </div>
      <input
        ref={pickAll}
        type="file"
        accept={`${ACCEPTED_AUDIO},${ACCEPTED_TRANSCRIPTS}`}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          bulk.add(files);
        }}
      />
      <input
        ref={pickAudio}
        type="file"
        accept={ACCEPTED_AUDIO}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          onSlotFiles("audio", files);
        }}
      />
      <input
        ref={pickTranscript}
        type="file"
        accept={ACCEPTED_TRANSCRIPTS}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          onSlotFiles("transcript", files);
        }}
      />
      {bulk.ignored.length > 0 ? (
        <p className="bulk-ignored">
          Ignored {plural(bulk.ignored.length, "file")} that{" "}
          {bulk.ignored.length === 1 ? "isn't" : "aren't"} audio or .rsml/.srt:{" "}
          {bulk.ignored.join(", ")}
        </p>
      ) : null}
      {bulk.rows.length > 0 ? (
        <>
          <div className="bulk-table-wrap">
            <table className="bulk-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Recording</th>
                  <th>Transcript</th>
                  <th>Status</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {bulk.rows.map((row) => (
                  <BulkUploadRow
                    key={row.key}
                    row={row}
                    issues={issues.get(row.key) ?? []}
                    editable={!bulk.running && row.state !== "done"}
                    onPick={(kind) => pick(row.key, kind)}
                    onRemoveFile={(file) => bulk.removeFile(row.key, file)}
                    onRemoveRow={() => bulk.removeRow(row.key)}
                    onNoTranscript={(noTranscript) => bulk.setNoTranscript(row.key, noTranscript)}
                    onAllowDuplicate={() => bulk.allowDuplicate(row.key)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="bulk-foot">
            <span className={blocked > 0 ? "bulk-issue" : "muted"}>
              {bulk.running ? "Uploading… keep this page open" : summaryOf(bulk.rows, blocked)}
            </span>
            {!bulk.running && pending.length < bulk.rows.length ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={bulk.clearFinished}
              >
                Clear added
              </button>
            ) : null}
            {pending.length > 0 ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!canUpload}
                onClick={() => void bulk.upload()}
              >
                {failed
                  ? `Retry ${plural(pending.length, "recording")}`
                  : `Upload ${plural(pending.length, "task")}`}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
