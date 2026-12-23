import { useState } from "react";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { transcriptsApi } from "@/lib/api/endpoints";

function saveFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function DownloadRsmlButton({
  taskId,
  taskName,
  flush,
}: {
  taskId: string;
  taskName: string;
  flush: () => Promise<unknown>;
}) {
  const api = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download(): Promise<void> {
    setBusy(true);
    try {
      await flush();
      saveFile(`${taskName}.rsml`, await transcriptsApi.exportRsml(api, taskId));
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-sm btn-primary"
      title="Download the current transcript as an .rsml file"
      disabled={busy}
      onClick={() => void download()}
    >
      <i className="bi bi-download" /> Download RSML
    </button>
  );
}
