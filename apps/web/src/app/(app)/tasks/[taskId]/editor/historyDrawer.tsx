import type { TranscriptVersion, VersionAuthorRole, VersionEvent } from "@bhashacheck/contracts";
import { useEffect, useState } from "react";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { versionsApi } from "@/lib/api/endpoints";
import { useVersions } from "@/lib/queries";
import { VersionModal, type VersionTab } from "./versionModal";

const EVENT_LABELS: Record<VersionEvent, string> = {
  submitted: "Submitted",
  approved: "Approved",
  sent_back: "Sent back",
  restored: "Restored",
  imported: "Imported",
  edited: "Edited",
};

const ROLE_LABELS: Record<VersionAuthorRole, string> = {
  annotator: "annotator",
  reviewer: "reviewer",
  admin: "admin",
};

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function VersionEntry({
  version,
  latest,
  downloading,
  onView,
  onDownload,
}: {
  version: TranscriptVersion;
  latest: boolean;
  downloading: boolean;
  onView: (tab: VersionTab) => void;
  onDownload: () => void;
}) {
  const { author, annotator, reviewer, stats } = version;
  const restored = version.restoredFrom === null ? "" : ` v${version.restoredFrom}`;
  return (
    <li className={`version version-${version.event}`}>
      <span className="version-dot" aria-hidden="true" />
      <div className="version-body">
        <div className="version-title">
          <strong>v{version.number}</strong> {EVENT_LABELS[version.event]}
          {restored} <span className="muted">· {version.stage}</span>
        </div>
        <div className="version-meta">
          {author.name || "Unknown"} ({ROLE_LABELS[author.role]}) ·{" "}
          <time dateTime={version.createdAt}>{timeFormat.format(new Date(version.createdAt))}</time>
        </div>
        {version.message ? <p className="version-message">{version.message}</p> : null}
        <div className="version-meta">
          Annotator: {annotator?.name ?? "none"}
          {reviewer ? ` · Reviewer: ${reviewer.name}` : ""}
        </div>
        <div className="version-foot">
          <span className="version-stats">
            {plural(stats.segments, "segment")} · <i className="bi bi-check2-circle" />{" "}
            {stats.verified} · <i className="bi bi-flag" /> {stats.flagged} ·{" "}
            {plural(stats.speakers, "speaker")}
          </span>
        </div>
        <div className="version-actions">
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => onView("transcript")}
          >
            View version
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => onView("raw")}
          >
            View raw transcript
          </button>
          {latest ? null : (
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => onView("changes")}
            >
              Diff with latest
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            title="Download"
            aria-label={`Download version ${version.number}`}
            disabled={downloading}
            onClick={onDownload}
          >
            <i className="bi bi-download" aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );
}

export function HistoryDrawer({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const versions = useVersions(taskId);
  const [downloading, setDownloading] = useState<number | null>(null);

  const [viewing, setViewing] = useState<{ version: TranscriptVersion; tab: VersionTab } | null>(
    null,
  );
  const latest = Math.max(0, ...(versions.data?.versions.map((version) => version.number) ?? []));
  const viewerOpen = viewing !== null;

  useEffect(() => {
    if (viewerOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, viewerOpen]);

  async function download(number: number): Promise<void> {
    setDownloading(number);
    try {
      const { download: link } = await versionsApi.get(api, taskId, number);
      window.location.assign(link.url);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" aria-label="Version history">
        <div className="drawer-head">
          <strong>History</strong>
          <button type="button" className="icon-btn" aria-label="Close history" onClick={onClose}>
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div className="drawer-body">
          {versions.isPending ? <p className="muted small">Loading history…</p> : null}
          {versions.isError ? (
            <div className="alert alert-danger small">{errorMessage(versions.error)}</div>
          ) : null}
          {versions.data?.versions.length === 0 ? (
            <p className="muted small">
              No versions yet. A version of the RSML file is saved for each editing session, and
              each time this task is submitted, approved or sent back.
            </p>
          ) : null}
          <ol className="version-timeline">
            {versions.data?.versions.map((version) => (
              <VersionEntry
                key={version.number}
                version={version}
                latest={version.number === latest}
                onView={(tab) => setViewing({ version, tab })}
                downloading={downloading === version.number}
                onDownload={() => void download(version.number)}
              />
            ))}
          </ol>
        </div>
      </aside>
      {viewing ? (
        <VersionModal
          taskId={taskId}
          version={viewing.version}
          latest={latest}
          initialTab={viewing.tab}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  );
}
