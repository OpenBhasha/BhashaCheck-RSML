"use client";

import Link from "next/link";
import { useState } from "react";

export function UserMenu({ label, onSignOut }: { label: string; onSignOut?: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="user-menu" onKeyDown={(event) => event.key === "Escape" && close()}>
      <button
        type="button"
        className="icon-btn"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <i className="bi bi-person-circle" aria-hidden="true" />
      </button>
      {open ? (
        <>
          <div className="user-menu-backdrop" onClick={close} aria-hidden="true" />
          <div className="user-menu-panel">
            <div className="user-menu-name">{label}</div>
            <Link href="/profile" onClick={close}>
              <i className="bi bi-person" aria-hidden="true" /> Your profile
            </Link>
            {onSignOut ? (
              <button type="button" onClick={onSignOut}>
                <i className="bi bi-box-arrow-right" aria-hidden="true" /> Sign out
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
