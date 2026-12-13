"use client";

import type { User } from "@bhashacheck/contracts";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ROLE_LABELS } from "@/lib/labels";
import { useSession } from "@/lib/session";
import { useIsViewing } from "@/lib/viewing";
import { Brand } from "./brand";

function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={href} className={active ? "active" : undefined}>
      {label}
    </Link>
  );
}

export function AppHeader({ user }: { user: User }) {
  const { signOut } = useSession();
  const viewing = useIsViewing();
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <header className="app-header">
      <Brand />
      <div className="header-right">
        <nav className="app-nav" aria-label="Main">
          <NavLink href="/projects" label="Projects" />
          {user.role === "super_admin" ? <NavLink href="/admin/users" label="Users" /> : null}
        </nav>
        <Link href="/profile" className="user-chip" title="Your profile">
          <i className="bi bi-person-circle" aria-hidden="true" />
          <span>
            {user.name} · {ROLE_LABELS[user.role]}
          </span>
        </Link>
        {viewing ? null : (
          <button
            type="button"
            className="icon-btn"
            title="Sign out"
            aria-label="Sign out"
            onClick={() => void handleSignOut()}
          >
            <i className="bi bi-box-arrow-right" />
          </button>
        )}
      </div>
    </header>
  );
}
