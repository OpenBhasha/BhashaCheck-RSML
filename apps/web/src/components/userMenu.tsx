"use client";

import Link from "next/link";
import { useState } from "react";
import { APP_VERSION } from "@/lib/version";

export function UserMenu({
  name,
  role,
  onSignOut,
}: {
  name: string;
  role: string;
  onSignOut?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="user-menu" onKeyDown={(event) => event.key === "Escape" && close()}>
      <button
        type="button"
        className="user-menu-toggle"
        aria-label={`Account menu for ${name}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <i className="bi bi-person-circle" aria-hidden="true" />
        <span>{name}</span>
      </button>
      {open ? (
        <>
          <div className="user-menu-backdrop" onClick={close} aria-hidden="true" />
          <div className="user-menu-panel">
            <div className="user-menu-name">
              {name} · {role}
            </div>
            <Link href="/profile" onClick={close}>
              <i className="bi bi-person" aria-hidden="true" /> Your profile
            </Link>
            <Link href="/progress" onClick={close}>
              <i className="bi bi-bar-chart" aria-hidden="true" /> Progress
            </Link>
            {onSignOut ? (
              <button type="button" onClick={onSignOut}>
                <i className="bi bi-box-arrow-right" aria-hidden="true" /> Sign out
              </button>
            ) : null}
            <div className="user-menu-version">BhashaCheck v{APP_VERSION}</div>
          </div>
        </>
      ) : null}
    </div>
  );
}
