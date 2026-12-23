import {
  BHASHACHECK_VERSION,
  DEFAULT_SPEAKER_ID,
  RSML_VERSION,
  type Speaker,
  type TagDefaults,
  type TagOverrides,
  type UpdateTaskDefaultsRequest,
} from "@bhashacheck/contracts";
import { useEffect } from "react";
import { TagDefaultSelects } from "@/components/tagDefaultSelects";
import { TagSetsPanel } from "@/components/tagSetsPanel";
import { speakerLabel } from "./labels";
import { ImportButton } from "./transcriptSetup";
import type { TranscriptImport } from "./useTranscriptImport";

export function SettingsDrawer({
  rsml,
  projectId,
  canEditTags,
  speakers,
  defaults,
  projectDefaults,
  tagOverrides,
  onDefaults,
  readOnly,
  importer,
  onInsights,
  onAdd,
  onEdit,
  onRemove,
  onFill,
  onClose,
}: {
  rsml: boolean;
  projectId: string;
  canEditTags: boolean;
  speakers: readonly Speaker[];
  defaults: TagDefaults;
  projectDefaults: TagDefaults;
  tagOverrides: TagOverrides;
  onDefaults: (patch: UpdateTaskDefaultsRequest) => void;
  readOnly: boolean;
  importer: TranscriptImport | null;
  onInsights: () => void;
  onAdd: () => void;
  onEdit: (speaker: Speaker) => void;
  onRemove: (speaker: Speaker) => void;
  onFill: (speaker: Speaker) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" aria-label="Settings">
        <div className="drawer-head">
          <strong>Settings</strong>
          <button type="button" className="icon-btn" aria-label="Close settings" onClick={onClose}>
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div className="drawer-body">
          {importer ? (
            <section>
              <h4>Transcript</h4>
              <p className="muted small">Replace the segments with an RSML or SRT file.</p>
              <ImportButton importer={importer} />
            </section>
          ) : null}
          {rsml ? (
            <>
              <section>
                <h4>Tag defaults</h4>
                <p className="muted small">
                  For this task. The chosen code is suggested first when tagging. Codes come from
                  the RSML tags below.
                </p>
                <TagDefaultSelects
                  value={defaults}
                  inherited={projectDefaults}
                  tagOverrides={tagOverrides}
                  disabled={readOnly}
                  onChange={onDefaults}
                />
              </section>
              <section>
                <h4>RSML tags</h4>
                <p className="muted small">
                  The tag vocabulary the RSML editor autocompletes and validates against.
                  {canEditTags
                    ? " Changes apply to every task in this project and reach open editors at once."
                    : " Project admins can change it."}
                </p>
                <TagSetsPanel projectId={projectId} editable={canEditTags} />
              </section>
            </>
          ) : null}
          <section>
            <h4>Speakers</h4>
            <div className="spk-rows">
              {speakers.length === 0 ? <p className="muted small">No speakers yet.</p> : null}
              {speakers.map((speaker) => {
                const label = speakerLabel(speaker);
                const locked = speaker.id === DEFAULT_SPEAKER_ID;
                return (
                  <div key={speaker.id} className="spk-row">
                    <span className="spk-row-label">
                      {label}
                      {locked ? <span className="spk-default-tag">default</span> : null}
                    </span>
                    <span className="flex-spacer" />
                    <button
                      type="button"
                      className="spk-fill"
                      aria-label={`Assign ${label} to every unassigned segment`}
                      title={`Assign ${label} to every segment with no speaker set yet`}
                      disabled={readOnly}
                      onClick={() => onFill(speaker)}
                    >
                      <i className="bi bi-person-check" />
                    </button>
                    <button
                      type="button"
                      className="spk-edit"
                      aria-label={`Edit ${label}`}
                      disabled={readOnly}
                      onClick={() => onEdit(speaker)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="spk-remove"
                      aria-label={`Remove ${label}`}
                      title={locked ? "Speaker 1 can't be removed" : undefined}
                      disabled={readOnly || locked}
                      onClick={() => onRemove(speaker)}
                    >
                      &times;
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary spk-add"
              disabled={readOnly}
              onClick={onAdd}
            >
              Add speaker
            </button>
          </section>
          {rsml ? (
            <section>
              <h4>Insights</h4>
              <p className="muted small">How often each RSML tag is used in this task.</p>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={onInsights}
              >
                <i className="bi bi-bar-chart" /> View insights
              </button>
            </section>
          ) : null}
          <section>
            <h4>About</h4>
            <p className="muted small">
              BhashaCheck v{BHASHACHECK_VERSION}
              {rsml ? ` · rsml v${RSML_VERSION}` : ""}
            </p>
          </section>
        </div>
      </aside>
    </>
  );
}
