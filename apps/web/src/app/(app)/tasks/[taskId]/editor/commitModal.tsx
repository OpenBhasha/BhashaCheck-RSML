import { MAX_VERSION_MESSAGE_CHARS } from "@bhashacheck/contracts";
import { useState } from "react";
import { EditorModal } from "./editorModal";

export type CommitPrompt = { title: string; question: string; confirmLabel: string };

export function CommitModal({
  prompt,
  onConfirm,
  onClose,
}: {
  prompt: CommitPrompt;
  onConfirm: (message: string) => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");

  return (
    <EditorModal
      title={prompt.title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onConfirm(message.trim())}
          >
            {prompt.confirmLabel}
          </button>
        </>
      }
    >
      <p>{prompt.question}</p>
      <label className="form-label small mb-1" htmlFor="commit-message">
        Message for the history (optional)
      </label>
      <textarea
        id="commit-message"
        className="form-control form-control-sm"
        rows={3}
        maxLength={MAX_VERSION_MESSAGE_CHARS}
        placeholder="e.g. Fixed speaker names after 12:00"
        value={message}
        onChange={(event) => setMessage(event.target.value)}
      />
      <div className="muted small text-end">
        {message.length}/{MAX_VERSION_MESSAGE_CHARS}
      </div>
    </EditorModal>
  );
}
