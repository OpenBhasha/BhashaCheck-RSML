import type { SegmentMarks } from "./segmentRow";
import type { Preferences, Segment } from "@bhashacheck/contracts";
import type { IssueHits } from "@/lib/rsml";
import type { SaveState } from "./useAutosave";

export const FONT_SIZE = { min: 12, max: 20, default: 16 } as const;

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "All changes saved",
  saving: "Saving...",
  failed: "Save failed",
};

const SAVE_CLASS: Record<SaveState, string> = { saved: "saved", saving: "dirty", failed: "error" };

function flaggedTitle(flaggedOnly: boolean, flagged: number): string {
  if (flaggedOnly) return "Showing only the flagged segments - click to show every segment";
  return flagged ? "Click to show only the flagged segments" : "No flagged segments";
}

type IssueKind = keyof IssueHits;

const ISSUE_TEXT = {
  errors: {
    noun: "RSML error",
    single: "error",
    on: "bi-x-octagon-fill",
    off: "bi-check-circle-fill",
  },
  warnings: {
    noun: "RSML warning",
    single: "warning",
    on: "bi-exclamation-triangle-fill",
    off: "bi-exclamation-triangle",
  },
} as const;

function IssueButton({
  kind,
  hits,
  segments,
  onJump,
}: {
  kind: IssueKind;
  hits: IssueHits[IssueKind];
  segments: readonly Segment[];
  onJump: (kind: IssueKind) => void;
}) {
  const text = ISSUE_TEXT[kind];
  const total = hits.reduce((sum, hit) => sum + hit.count, 0);
  const first = hits[0];
  const title = first
    ? `Click to jump to the first ${text.single} (segment ${segments.findIndex((segment) => segment.id === first.id) + 1}); ${hits.length} segment${hits.length === 1 ? "" : "s"} affected`
    : `No RSML ${kind} in any segment`;
  return (
    <button
      type="button"
      className={`rsml-issue-btn ${kind}${total ? " has-issues" : ""}`}
      title={title}
      onClick={() => onJump(kind)}
    >
      <i className={`bi ${total ? text.on : text.off}`} />
      <span>
        {total} {text.noun}
        {total === 1 ? "" : "s"}
      </span>
    </button>
  );
}

export function EditorStatus({
  segments,
  readOnly,
  marks,
  flaggedOnly,
  saveState,
  issues,
  onVerifyAll,
  onToggleFlagged,
  onJumpToIssue,
}: {
  segments: readonly Segment[];
  readOnly: boolean;
  marks: SegmentMarks;
  flaggedOnly: boolean;
  saveState: SaveState;
  issues: IssueHits | null;
  onVerifyAll: (verified: boolean) => void;
  onToggleFlagged: () => void;
  onJumpToIssue: (kind: IssueKind) => void;
}) {
  const total = segments.length;
  const verified = segments.filter((segment) => segment.verified).length;
  const flagged = segments.filter((segment) => segment.flagged).length;
  const partlyVerified = verified > 0 && verified < total;

  return (
    <div className="editor-status">
      <span className="seg-count">
        <span>{total}</span> segments
      </span>
      {marks.working === "reviewed" ? (
        <>
          {marks.showReviewed ? (
            <span className="seg-count">
              {segments.filter((segment) => segment.reviewed).length} / {total} reviewed
            </span>
          ) : null}
          <label className="verify-toggle">
            <input
              ref={(element) => {
                if (element) element.indeterminate = partlyVerified;
              }}
              type="checkbox"
              checked={total > 0 && verified === total}
              disabled={readOnly || marks.verifiedLocked || total === 0}
              onChange={(event) => onVerifyAll(event.target.checked)}
            />
            <span>
              <span>
                {verified} / {total}
              </span>{" "}
              verified
            </span>
          </label>
        </>
      ) : (
        <>
          <label className="verify-toggle">
            <input
              ref={(element) => {
                if (element) element.indeterminate = partlyVerified;
              }}
              type="checkbox"
              checked={total > 0 && verified === total}
              disabled={readOnly || marks.verifiedLocked || total === 0}
              onChange={(event) => onVerifyAll(event.target.checked)}
            />
            <span>
              <span>
                {verified} / {total}
              </span>{" "}
              verified
            </span>
          </label>
          {marks.showReviewed ? (
            <span className="seg-count">
              {segments.filter((segment) => segment.reviewed).length} / {total} reviewed
            </span>
          ) : null}
        </>
      )}
      <button
        type="button"
        className={`flagged-btn${flagged ? " has-flagged" : ""}`}
        aria-pressed={flaggedOnly}
        title={flaggedTitle(flaggedOnly, flagged)}
        onClick={onToggleFlagged}
      >
        <i className={flagged || flaggedOnly ? "bi bi-flag-fill" : "bi bi-flag"} />
        <span>{flagged} flagged</span>
      </button>
      {issues ? (
        <>
          <IssueButton
            kind="errors"
            hits={issues.errors}
            segments={segments}
            onJump={onJumpToIssue}
          />
          <IssueButton
            kind="warnings"
            hits={issues.warnings}
            segments={segments}
            onJump={onJumpToIssue}
          />
        </>
      ) : null}
      <span className={`save-indicator ${SAVE_CLASS[saveState]}`}>{SAVE_TEXT[saveState]}</span>
    </div>
  );
}

export function ViewControls({
  rsml,
  renderMode,
  hideDisfluencies,
  fontSize,
  onRenderMode,
  onHideDisfluencies,
  onFontSize,
}: {
  rsml: boolean;
  renderMode: Preferences["renderMode"];
  hideDisfluencies: boolean;
  fontSize: number;
  onRenderMode: (mode: Preferences["renderMode"]) => void;
  onHideDisfluencies: (hide: boolean) => void;
  onFontSize: (size: number) => void;
}) {
  return (
    <div className="editor-view">
      {rsml ? (
        <>
          <div
            className="form-check form-switch rsml-display-switch"
            title="Toggle the RSML preview between normalized and verbatim text, for every segment"
          >
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="rsml-mode-toggle"
              checked={renderMode === "normalized"}
              onChange={(event) => onRenderMode(event.target.checked ? "normalized" : "verbatim")}
            />
            <label className="form-check-label rsml-mode-label" htmlFor="rsml-mode-toggle">
              {renderMode === "normalized" ? "Normalized" : "Verbatim"}
            </label>
          </div>
          <div
            className="form-check form-switch rsml-display-switch"
            title="Hide disfluency spans (fillers, repetitions, etc.) in the RSML preview, for every segment"
          >
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="rsml-hide-disfluencies-toggle"
              checked={hideDisfluencies}
              onChange={(event) => onHideDisfluencies(event.target.checked)}
            />
            <label className="form-check-label" htmlFor="rsml-hide-disfluencies-toggle">
              Hide disfluencies
            </label>
          </div>
        </>
      ) : null}
      <div className="font-size-ctl" title="Segment text size">
        <button
          type="button"
          aria-label="Decrease text size"
          disabled={fontSize <= FONT_SIZE.min}
          onClick={() => onFontSize(fontSize - 1)}
        >
          A-
        </button>
        <button
          type="button"
          aria-label="Reset text size to default"
          onClick={() => onFontSize(FONT_SIZE.default)}
        >
          A
        </button>
        <button
          type="button"
          aria-label="Increase text size"
          disabled={fontSize >= FONT_SIZE.max}
          onClick={() => onFontSize(fontSize + 1)}
        >
          A+
        </button>
      </div>
    </div>
  );
}
