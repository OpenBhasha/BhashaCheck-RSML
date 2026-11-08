"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type DragEvent, useRef, useState } from "react";
import { errorMessage } from "@/components/forms";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import { ACCEPTED_AUDIO, audioContentType, putFile } from "@/lib/upload";

type UploadState = "waiting" | "uploading" | "processing" | "done" | "failed";

type UploadItem = {
  id: number;
  name: string;
  progress: number;
  state: UploadState;
  error?: string;
};

const STATE_LABELS: Record<UploadState, string> = {
  waiting: "Waiting",
  uploading: "Uploading",
  processing: "Checking audio",
  done: "Added",
  failed: "Failed",
};

let nextUploadId = 0;

export function UploadPanel({ projectId }: { projectId: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);

  function update(id: number, patch: Partial<UploadItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function uploadOne(id: number, file: File) {
    const contentType = audioContentType(file);
    if (!contentType) {
      update(id, { state: "failed", error: "Not an audio file" });
      return;
    }
    try {
      update(id, { state: "uploading" });
      const target = await tasksApi.uploadTarget(api, projectId, {
        fileName: file.name,
        contentType,
        sizeBytes: file.size,
      });
      await putFile(target.uploadUrl, file, target.headers, (progress) => update(id, { progress }));
      update(id, { state: "processing", progress: 1 });
      await tasksApi.create(api, projectId, {
        storageKey: target.storageKey,
        originalName: file.name,
      });
      update(id, { state: "done" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
      ]);
    } catch (error) {
      update(id, { state: "failed", error: errorMessage(error) });
    }
  }

  async function handleFiles(files: File[]) {
    const queued = files.map((file) => ({ file, id: nextUploadId++ }));
    setItems((current) => [
      ...queued.map(({ file, id }) => ({
        id,
        name: file.name,
        progress: 0,
        state: "waiting" as const,
      })),
      ...current,
    ]);
    for (const { file, id } of queued) await uploadOne(id, file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    void handleFiles([...event.dataTransfer.files]);
  }

  return (
    <div className="panel mb-3">
      <div
        className={`dropzone${dragOver ? " dragover" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <i className="bi bi-cloud-arrow-up" aria-hidden="true" />
        <div className="dz-title">Drop recordings here, or click to choose</div>
        <div className="dz-sub">
          Each file becomes one task · wav, mp3, m4a, flac, ogg, opus, webm
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_AUDIO}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void handleFiles(files);
        }}
      />
      {items.length > 0 ? (
        <ul className="upload-list">
          {items.map((item) => (
            <li key={item.id} className={`upload-${item.state}`}>
              <span className="upload-name">{item.name}</span>
              <span className="upload-state">
                {item.state === "uploading"
                  ? `${STATE_LABELS.uploading} ${Math.round(item.progress * 100)}%`
                  : (item.error ?? STATE_LABELS[item.state])}
              </span>
              <span className="upload-bar">
                <span style={{ width: `${Math.round(item.progress * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
