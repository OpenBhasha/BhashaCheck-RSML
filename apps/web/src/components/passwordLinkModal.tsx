"use client";

import { EditorModal } from "@/app/(app)/tasks/[taskId]/editor/editorModal";
import { useToast } from "./toasts";

export type PasswordLink = { name: string; url: string; expiresAt: string };

export function PasswordLinkModal({ link, onClose }: { link: PasswordLink; onClose: () => void }) {
  const toast = useToast();

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link.url);
      toast("Link copied.", "success");
    } catch {
      toast("Couldn't copy; select the link and copy it yourself.", "error");
    }
  }

  return (
    <EditorModal
      title={`Password reset link for ${link.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void copy()}>
            <i className="bi bi-clipboard" /> Copy link
          </button>
        </>
      }
    >
      <p className="small">
        Send this link only to {link.name}. Anyone who has it can set their password. It works once
        and expires at {new Date(link.expiresAt).toLocaleTimeString()}.
      </p>
      <input
        className="form-control form-control-sm"
        aria-label="Reset link"
        readOnly
        value={link.url}
        onFocus={(event) => event.target.select()}
      />
    </EditorModal>
  );
}
