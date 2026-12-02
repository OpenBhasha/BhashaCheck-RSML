import { MAX_TRANSCRIPT_FILE_BYTES, type TranscriptImportResponse } from "@bhashacheck/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { transcriptsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import type { Autosave } from "./useAutosave";

export type TranscriptImport = {
  importFile: (file: File) => Promise<void>;
  busy: boolean;
};

export const ACCEPTED_TRANSCRIPTS = ".rsml,.srt,.txt";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function summary(result: TranscriptImportResponse, fileName: string): string {
  const settings = result.configApplied ? " (plus settings and tag set)" : "";
  return `Imported ${plural(result.segmentsImported, "segment")}${settings} from ${fileName}`;
}

export function useTranscriptImport({
  taskId,
  projectId,
  segmentCount,
  autosave,
}: {
  taskId: string;
  projectId: string;
  segmentCount: number;
  autosave: Autosave;
}): TranscriptImport {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { flush } = autosave;

  const importFile = useCallback(
    async (file: File) => {
      if (file.size > MAX_TRANSCRIPT_FILE_BYTES) {
        toast(
          `${file.name} is larger than ${MAX_TRANSCRIPT_FILE_BYTES / 1024 / 1024} MB.`,
          "error",
        );
        return;
      }
      const replaceExisting = segmentCount > 0;
      const question = `Replace all ${plural(segmentCount, "segment")} with the ones in ${file.name}? The current segments are kept in the revision history.`;
      if (replaceExisting && !window.confirm(question)) return;
      setBusy(true);
      try {
        await flush();
        const text = await file.text();
        const result = await transcriptsApi.importFile(api, taskId, {
          text,
          fileName: file.name,
          replaceExisting,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.task(taskId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
        ]);
        toast(summary(result, file.name), "success");
        if (result.configError) {
          toast(`The file's settings and tag set weren't applied: ${result.configError}`, "error");
        }
        if (result.warnings.length > 0) toast(result.warnings.join(" · "), "warn");
      } catch (error) {
        toast(errorMessage(error), "error");
      } finally {
        setBusy(false);
      }
    },
    [api, flush, projectId, queryClient, segmentCount, taskId, toast],
  );

  return { importFile, busy };
}
