import { type DragEvent, useRef, useState } from "react";
import { ACCEPTED_TRANSCRIPTS, type TranscriptImport } from "./useTranscriptImport";

export function TranscriptSetup({ importer }: { importer: TranscriptImport }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const [file] = event.dataTransfer.files;
    if (file) void importer.importFile(file);
  }

  return (
    <section className="transcript-setup">
      <div className="screen-inner">
        <div className="screen-head">
          <h2>Upload RSML or SRT</h2>
        </div>
        <div
          className={`dropzone${dragOver ? " dragover" : ""}`}
          role="button"
          tabIndex={0}
          aria-disabled={importer.busy}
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
          <i className="bi bi-filetype-txt" aria-hidden="true" />
          <div className="dz-title">
            {importer.busy ? "Importing…" : "Drop an RSML or SRT file here, or click to choose"}
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TRANSCRIPTS}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importer.importFile(file);
          }}
        />
        <div className="setup-skip">
          <p className="muted small">Or drag on the waveform below to create segments by hand.</p>
        </div>
      </div>
    </section>
  );
}

export function ImportButton({ importer }: { importer: TranscriptImport }) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        title="Replace the segments with an RSML or SRT file"
        disabled={importer.busy}
        onClick={() => inputRef.current?.click()}
      >
        <i className="bi bi-upload" /> {importer.busy ? "Importing…" : "Import"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TRANSCRIPTS}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importer.importFile(file);
        }}
      />
    </>
  );
}
