import { type Task, updateTaskMetadataRequestSchema } from "@bhashacheck/contracts";
import { useState } from "react";
import { EditorModal } from "@/app/(app)/tasks/[taskId]/editor/editorModal";
import { formatBytes, formatDate, formatDuration } from "@/lib/format";
import { TASK_STAGE_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";
import { progressFacts } from "@/lib/taskProgress";
import { SCORE_LABELS, taskTitle } from "@/lib/taskText";

type Row = { id: number; key: string; value: string };

type Metadata = Task["metadata"];

function Facts({ task }: { task: Task }) {
  const facts = [
    ["Task", task.name],
    ["File", task.audio.originalName],
    ["Duration", formatDuration(task.audio.durationMs)],
    ["Size", formatBytes(task.audio.sizeBytes)],
    ["Stage", `${TASK_STAGE_LABELS[task.stage]}, ${TASK_STATUS_LABELS[task.status]}`],
    ["Annotator", task.assignee?.name ?? "not assigned"],
    ["Reviewer", task.reviewer?.name ?? "not assigned"],
    ["Added", formatDate(task.createdAt)],
    ["Updated", formatDate(task.updatedAt)],
  ];
  return <FactList facts={facts} />;
}

function FactList({ facts }: { facts: readonly (readonly string[])[] }) {
  return (
    <dl className="info-list">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Scores({ scores }: { scores: Task["scores"] }) {
  const entries = Object.entries(scores);
  if (entries.length === 0) return null;
  return (
    <>
      <h3 className="info-heading">Across segments</h3>
      <table className="table table-sm info-scores">
        <thead>
          <tr>
            <th>Value</th>
            <th>Mean</th>
            <th>Min</th>
            <th>Max</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([key, score]) => (
            <tr key={key}>
              <td>{SCORE_LABELS[key] ?? key}</td>
              <td>{score.mean}</td>
              <td>{score.min}</td>
              <td>{score.max}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function MetadataList({ metadata }: { metadata: Metadata }) {
  const entries = Object.entries(metadata);
  if (entries.length === 0) return <p className="small muted">No metadata.</p>;
  return (
    <dl className="info-list">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>
            {/^https?:\/\/\S+$/.test(value) ? (
              <a href={value} target="_blank" rel="noopener noreferrer">
                {value}
              </a>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function problemWith(rows: readonly Row[]): string | null {
  const keys = rows.map((row) => row.key);
  const repeated = keys.find((key, index) => keys.indexOf(key) !== index);
  if (repeated !== undefined) return `“${repeated}” is listed twice.`;
  const parsed = updateTaskMetadataRequestSchema.safeParse({
    metadata: Object.fromEntries(rows.map((row) => [row.key, row.value])),
  });
  if (parsed.success) return null;
  return "A key can't be empty, contain = or start with # ; [ and values must fit on one line.";
}

function MetadataForm({
  metadata,
  onSave,
}: {
  metadata: Metadata;
  onSave: (metadata: Metadata) => Promise<boolean>;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    Object.entries(metadata).map(([key, value], id) => ({ id, key, value })),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (id: number, patch: Partial<Row>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  async function save(): Promise<void> {
    const trimmed = rows.map((row) => ({
      ...row,
      key: row.key.trim(),
      value: row.value.trim(),
    }));
    const filled = trimmed.filter((row) => row.key || row.value);
    const found = problemWith(filled);
    setProblem(found);
    if (found) return;
    setBusy(true);
    await onSave(Object.fromEntries(filled.map((row) => [row.key, row.value])));
    setBusy(false);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {rows.map((row) => (
        <div className="info-row" key={row.id}>
          <input
            className="form-control form-control-sm"
            aria-label="Metadata key"
            value={row.key}
            onChange={(event) => change(row.id, { key: event.target.value })}
          />
          <input
            className="form-control form-control-sm"
            aria-label={`Value of ${row.key || "the new key"}`}
            value={row.value}
            onChange={(event) => change(row.id, { value: event.target.value })}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${row.key || "this row"}`}
            onClick={() => setRows(rows.filter((other) => other.id !== row.id))}
          >
            <i className="bi bi-trash" />
          </button>
        </div>
      ))}
      {problem ? <div className="alert alert-danger py-2 small">{problem}</div> : null}
      <div className="info-actions">
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() =>
            setRows([
              ...rows,
              { id: Math.max(-1, ...rows.map((row) => row.id)) + 1, key: "", value: "" },
            ])
          }
        >
          Add field
        </button>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
          Save metadata
        </button>
      </div>
    </form>
  );
}

export function TaskInfoModal({
  task,
  onSave,
  onClose,
}: {
  task: Task;
  onSave?: ((metadata: Metadata) => Promise<boolean>) | undefined;
  onClose: () => void;
}) {
  return (
    <EditorModal title={taskTitle(task)} className="info-modal" onClose={onClose}>
      <Facts task={task} />
      <h3 className="info-heading">Progress</h3>
      <FactList facts={progressFacts(task)} />
      <Scores scores={task.scores} />
      <h3 className="info-heading">Metadata</h3>
      {onSave ? (
        <MetadataForm metadata={task.metadata} onSave={onSave} />
      ) : (
        <MetadataList metadata={task.metadata} />
      )}
    </EditorModal>
  );
}
