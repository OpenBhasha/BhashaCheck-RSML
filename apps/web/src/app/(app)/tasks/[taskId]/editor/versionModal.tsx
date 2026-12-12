import type { TranscriptVersion } from "@bhashacheck/contracts";
import {
  type CueChange,
  diffCues,
  diffWords,
  type ParsedCue,
  type ParsedTranscript,
  parseTranscript,
} from "@bhashacheck/rsml-format";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { errorMessage } from "@/components/forms";
import { useApi } from "@/lib/api/context";
import { versionsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import { EditorModal } from "./editorModal";
import { formatClock } from "./time";

export type VersionTab = "transcript" | "raw" | "changes";

const TAB_LABELS: Record<VersionTab, string> = {
  transcript: "View version",
  raw: "Raw transcript",
  changes: "Changes to latest",
};

function useVersionText(taskId: string, number: number) {
  const api = useApi();
  return useQuery({
    queryKey: [...queryKeys.versions(taskId), number, "text"],
    queryFn: () => versionsApi.text(api, taskId, number),
    staleTime: Infinity,
  });
}

function timeRange(cue: ParsedCue): string {
  return `${formatClock(cue.startMs)} – ${formatClock(cue.endMs)}`;
}

function facts(cue: ParsedCue): Record<string, string> {
  const { meta } = cue;
  return {
    Time: timeRange(cue),
    Speaker: String(meta?.speakerId ?? "none"),
    Verified: meta?.verified ? "yes" : "no",
    Flagged: meta?.flagged ? "yes" : "no",
    Note: meta?.note || "none",
  };
}

function CueHead({ cue }: { cue: ParsedCue }) {
  const { Speaker } = facts(cue);
  return (
    <div className="version-cue-head">
      <span className="mono">{timeRange(cue)}</span>
      <span>Speaker {Speaker}</span>
      {cue.meta?.verified ? <i className="bi bi-check2-circle" title="Verified" /> : null}
      {cue.meta?.flagged ? <i className="bi bi-flag-fill" title="Flagged" /> : null}
    </div>
  );
}

function TranscriptView({ transcript }: { transcript: ParsedTranscript }) {
  if (transcript.cues.length === 0) return <p className="muted">No segments.</p>;
  return (
    <ol className="version-cues">
      {transcript.cues.map((cue, index) => (
        <li key={index}>
          <CueHead cue={cue} />
          <div className="version-cue-text">{cue.text}</div>
          {cue.meta?.note ? <div className="muted small">Note: {cue.meta.note}</div> : null}
        </li>
      ))}
    </ol>
  );
}

// A verified segment's file carries no pipeline values (D-072), so they are compared only between unverified ones.
function pipelineValues(before: ParsedCue, after: ParsedCue): [object, object] {
  if (before.meta?.verified || after.meta?.verified) return [{}, {}];
  return [before.meta?.attributes ?? {}, after.meta?.attributes ?? {}];
}

function changedFacts(before: ParsedCue, after: ParsedCue): string[] {
  const [oldValues, nextValues] = pipelineValues(before, after);
  const old: Record<string, string> = { ...facts(before), ...oldValues };
  const next: Record<string, string> = { ...facts(after), ...nextValues };
  return Object.keys({ ...old, ...next })
    .filter((name) => old[name] !== next[name])
    .map((name) => `${name}: ${old[name] ?? "none"} → ${next[name] ?? "none"}`);
}

function Change({ change }: { change: CueChange }) {
  const cue = change.after ?? change.before;
  const parts =
    change.kind === "changed"
      ? diffWords(change.before.text, change.after.text)
      : [{ kind: "same", text: cue.text }];
  return (
    <li className={`diff-${change.kind}`}>
      <CueHead cue={cue} />
      <div className="version-cue-text">
        {parts.map((part, index) =>
          part.kind === "added" ? (
            <ins key={index}>{part.text}</ins>
          ) : part.kind === "removed" ? (
            <del key={index}>{part.text}</del>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </div>
      {change.kind === "changed"
        ? changedFacts(change.before, change.after).map((line) => (
            <div key={line} className="muted small">
              {line}
            </div>
          ))
        : null}
    </li>
  );
}

function speakerLines(transcript: ParsedTranscript): Map<number, string> {
  return new Map(
    (transcript.config?.speakers ?? []).map((speaker) => [
      speaker.id,
      `${speaker.gender}, ${speaker.language ?? "no language"}`,
    ]),
  );
}

function rosterChanges(before: ParsedTranscript, after: ParsedTranscript): string[] {
  const old = speakerLines(before);
  const next = speakerLines(after);
  return [...new Set([...old.keys(), ...next.keys()])]
    .filter((id) => old.get(id) !== next.get(id))
    .map((id) => `Speaker ${id}: ${old.get(id) ?? "not listed"} → ${next.get(id) ?? "removed"}`);
}

function ChangesView({
  taskId,
  before,
  latest,
}: {
  taskId: string;
  before: ParsedTranscript;
  latest: number;
}) {
  const text = useVersionText(taskId, latest);
  const after = useMemo(
    () => (text.data === undefined ? null : parseTranscript(text.data)),
    [text.data],
  );
  const changes = useMemo(() => (after ? diffCues(before.cues, after.cues) : []), [before, after]);
  if (text.isError) return <div className="alert alert-danger">{errorMessage(text.error)}</div>;
  if (!after) return <p className="muted">Loading v{latest}…</p>;
  const changed = changes.filter((change) => change.kind !== "same");
  const roster = rosterChanges(before, after);
  if (changed.length === 0 && roster.length === 0) {
    return <p className="muted">No differences in segments or speakers from v{latest}.</p>;
  }
  const count = (kind: CueChange["kind"]) =>
    changed.filter((change) => change.kind === kind).length;
  return (
    <>
      <p className="small muted">
        Compared with v{latest}: {count("changed")} changed, {count("added")} added,{" "}
        {count("removed")} removed.
      </p>
      {roster.map((line) => (
        <div key={line} className="small">
          {line}
        </div>
      ))}
      <ol className="version-cues">
        {changed.map((change, index) => (
          <Change key={index} change={change} />
        ))}
      </ol>
    </>
  );
}

export function VersionModal({
  taskId,
  version,
  latest,
  initialTab,
  onClose,
}: {
  taskId: string;
  version: TranscriptVersion;
  latest: number;
  initialTab: VersionTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const text = useVersionText(taskId, version.number);
  const transcript = useMemo(
    () => (text.data === undefined ? null : parseTranscript(text.data)),
    [text.data],
  );
  const tabs: VersionTab[] =
    version.number === latest ? ["transcript", "raw"] : ["transcript", "raw", "changes"];

  return (
    <EditorModal title={`Version ${version.number}`} className="version-modal" onClose={onClose}>
      <div className="btn-group btn-group-sm mb-3" role="group" aria-label="Version view">
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            className={`btn ${tab === key ? "btn-primary" : "btn-outline-secondary"}`}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>
      {text.isError ? <div className="alert alert-danger">{errorMessage(text.error)}</div> : null}
      {text.isPending ? <p className="muted">Loading version…</p> : null}
      {transcript && tab === "transcript" ? <TranscriptView transcript={transcript} /> : null}
      {transcript && tab === "raw" ? <pre className="version-raw">{text.data}</pre> : null}
      {transcript && tab === "changes" ? (
        <ChangesView taskId={taskId} before={transcript} latest={latest} />
      ) : null}
    </EditorModal>
  );
}
