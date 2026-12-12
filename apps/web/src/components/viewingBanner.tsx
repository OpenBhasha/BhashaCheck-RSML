"use client";

import type { User } from "@bhashacheck/contracts";
import { closeView, useIsViewing } from "@/lib/viewing";

export function ViewingBanner({ user }: { user: User }) {
  if (!useIsViewing()) return null;
  return (
    <div className="viewing-banner" role="status">
      <span>
        <i className="bi bi-eye" aria-hidden="true" /> Viewing as <strong>{user.name}</strong> (
        {user.email}). Nothing can be changed.
      </span>
      <button type="button" className="btn btn-sm btn-light" onClick={closeView}>
        Return to my account
      </button>
    </div>
  );
}
