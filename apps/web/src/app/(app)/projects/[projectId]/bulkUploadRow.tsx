import type { BulkRow, FileKind, RowIssue } from "@/lib/bulkPairing";

function size(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  return megabytes >= 1 ? `${megabytes.toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

function FileChip({
  label,
  problem,
  editable,
  onRemove,
}: {
  label: string;
  problem?: boolean;
  editable: boolean;
  onRemove: () => void;
}) {
  return (
    <span className={`file-chip${problem ? " file-chip-problem" : ""}`}>
      <span className="file-chip-name">{label}</span>
      {editable ? (
        <button
          type="button"
          className="file-chip-remove"
          aria-label="Remove file"
          onClick={onRemove}
        >
          <i className="bi bi-x" />
        </button>
      ) : null}
    </span>
  );
}

function transcriptLabel(row: BulkRow, file: File): string {
  if (row.transcripts.length !== 1) return file.name;
  if (!row.check) return `${file.name} · checking…`;
  if (row.check.problem) return `${file.name} · ${row.check.problem}`;
  return `${file.name} · ${row.check.cues} cues`;
}

function Status({
  row,
  issues,
  onAllowDuplicate,
}: {
  row: BulkRow;
  issues: readonly RowIssue[];
  onAllowDuplicate: () => void;
}) {
  if (row.state === "uploading") {
    const percent = Math.round(row.progress * 100);
    return (
      <div className="bulk-progress">
        <span>Uploading {percent}%</span>
        <span className="upload-bar">
          <span style={{ width: `${percent}%` }} />
        </span>
      </div>
    );
  }
  if (row.state === "creating") return <span className="muted">Creating the task…</span>;
  if (row.state === "done") {
    return (
      <div className="bulk-done">
        <span>
          <i className="bi bi-check-circle-fill" aria-hidden="true" /> Added
        </span>
        {row.warnings.map((warning) => (
          <div key={warning} className="bulk-warning">
            {warning}
          </div>
        ))}
      </div>
    );
  }
  if (row.state === "failed") return <span className="bulk-error">{row.error}</span>;
  const [issue] = issues;
  if (!issue) return <span className="bulk-ready">Ready</span>;
  if (issue.kind === "duplicate") {
    return (
      <div className="bulk-issue">
        <span>{issue.text}</span>
        <button type="button" className="btn btn-link btn-sm p-0" onClick={onAllowDuplicate}>
          Upload anyway
        </button>
      </div>
    );
  }
  return <span className="bulk-issue">{issue.text}</span>;
}

export function BulkUploadRow({
  row,
  issues,
  editable,
  onPick,
  onRemoveFile,
  onRemoveRow,
  onNoTranscript,
  onAllowDuplicate,
}: {
  row: BulkRow;
  issues: readonly RowIssue[];
  editable: boolean;
  onPick: (kind: FileKind) => void;
  onRemoveFile: (file: File) => void;
  onRemoveRow: () => void;
  onNoTranscript: (noTranscript: boolean) => void;
  onAllowDuplicate: () => void;
}) {
  return (
    <tr className={`bulk-row bulk-${row.state}`}>
      <td className="bulk-name">{row.name}</td>
      <td>
        <div className="bulk-cell">
          {row.audio.map((file) => (
            <FileChip
              key={file.name}
              label={`${file.name} · ${size(file.size)}`}
              editable={editable}
              onRemove={() => onRemoveFile(file)}
            />
          ))}
          {row.audio.length === 0 && editable ? (
            <button type="button" className="slot-btn" onClick={() => onPick("audio")}>
              <i className="bi bi-plus" aria-hidden="true" /> Add recording
            </button>
          ) : null}
        </div>
      </td>
      <td>
        <div className="bulk-cell">
          {row.noTranscript ? (
            <span className="muted small">
              No transcript
              {editable ? (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 ms-2"
                  onClick={() => onNoTranscript(false)}
                >
                  Undo
                </button>
              ) : null}
            </span>
          ) : (
            row.transcripts.map((file) => (
              <FileChip
                key={file.name}
                label={transcriptLabel(row, file)}
                problem={row.transcripts.length === 1 && Boolean(row.check?.problem)}
                editable={editable}
                onRemove={() => onRemoveFile(file)}
              />
            ))
          )}
          {!row.noTranscript && row.transcripts.length === 0 && editable ? (
            <>
              <button type="button" className="slot-btn" onClick={() => onPick("transcript")}>
                <i className="bi bi-plus" aria-hidden="true" /> Add .rsml/.srt
              </button>
              <button
                type="button"
                className="btn btn-link btn-sm p-0"
                onClick={() => onNoTranscript(true)}
              >
                No transcript
              </button>
            </>
          ) : null}
        </div>
      </td>
      <td>
        <Status row={row} issues={issues} onAllowDuplicate={onAllowDuplicate} />
      </td>
      <td className="bulk-actions">
        {editable ? (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${row.name}`}
            onClick={onRemoveRow}
          >
            <i className="bi bi-x-lg" />
          </button>
        ) : null}
      </td>
    </tr>
  );
}
