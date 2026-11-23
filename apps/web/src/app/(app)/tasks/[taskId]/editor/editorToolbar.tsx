import type { Preferences, Segment } from "@bhashacheck/contracts";
import type { ReactNode } from "react";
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

export function EditorToolbar({
  segments,
  readOnly,
  flaggedOnly,
  saveState,
  renderMode,
  hideDisfluencies,
  fontSize,
  onVerifyAll,
  onToggleFlagged,
  onRenderMode,
  onHideDisfluencies,
  onFontSize,
  onJumpToLatest,
  onOpenSettings,
  importButton,
}: {
  segments: readonly Segment[];
  readOnly: boolean;
  flaggedOnly: boolean;
  saveState: SaveState;
  renderMode: Preferences["renderMode"];
  hideDisfluencies: boolean;
  fontSize: number;
  onVerifyAll: (verified: boolean) => void;
  onToggleFlagged: () => void;
  onRenderMode: (mode: Preferences["renderMode"]) => void;
  onHideDisfluencies: (hide: boolean) => void;
  onFontSize: (size: number) => void;
  onJumpToLatest: () => void;
  onOpenSettings: () => void;
  importButton: ReactNode;
}) {
  const total = segments.length;
  const verified = segments.filter((segment) => segment.verified).length;
  const flagged = segments.filter((segment) => segment.flagged).length;
  const partlyVerified = verified > 0 && verified < total;

  return (
    <div className="editor-toolbar">
      <span className="seg-count">
        <span>{total}</span> segments
      </span>
      <label className="verify-toggle">
        <input
          ref={(element) => {
            if (element) element.indeterminate = partlyVerified;
          }}
          type="checkbox"
          checked={total > 0 && verified === total}
          disabled={readOnly || total === 0}
          onChange={(event) => onVerifyAll(event.target.checked)}
        />
        <span>
          <span>
            {verified} / {total}
          </span>{" "}
          verified
        </span>
      </label>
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
      <span className={`save-indicator ${SAVE_CLASS[saveState]}`}>{SAVE_TEXT[saveState]}</span>
      <span className="flex-spacer" />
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
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        title="Go to the segment after the last one you verified"
        onClick={onJumpToLatest}
      >
        <i className="bi bi-skip-end" /> Jump to latest
      </button>
      {importButton}
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        title="Speakers and settings"
        onClick={onOpenSettings}
      >
        <i className="bi bi-gear" /> Settings
      </button>
    </div>
  );
}
