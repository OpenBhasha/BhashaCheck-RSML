import { MAX_NOTE_LENGTH, type Segment } from "@bhashacheck/contracts";
import { useState } from "react";
import { EditorModal } from "./editorModal";

export function FlagModal({
  segment,
  onSave,
  onClose,
}: {
  segment: Segment;
  onSave: (flag: { flagged: boolean; note: string }) => void;
  onClose: () => void;
}) {
  const [flagged, setFlagged] = useState(segment.flagged);
  const [note, setNote] = useState(segment.note);

  return (
    <EditorModal
      title="Flag segment"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onSave({ flagged, note: note.trim() })}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form-check mb-2">
        <input
          type="checkbox"
          className="form-check-input"
          id="flag-modal-flagged"
          checked={flagged}
          onChange={(event) => setFlagged(event.target.checked)}
        />
        <label className="form-check-label" htmlFor="flag-modal-flagged">
          Flag this segment for review
        </label>
      </div>
      <label className="form-label small mb-1" htmlFor="flag-modal-note">
        Note
      </label>
      <textarea
        id="flag-modal-note"
        className="form-control"
        rows={4}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="Add a note..."
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
    </EditorModal>
  );
}
