"use client";

import Link from "next/link";
import { useSession } from "@/lib/session";

export default function ProjectsPage() {
  const { session } = useSession();
  const isSuperAdmin = session.status === "signedIn" && session.user.role === "super_admin";

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Projects</h2>
          <p>Projects and their tasks will appear here.</p>
        </div>
      </div>
      <div className="panel empty-state">
        <i className="bi bi-folder2-open" aria-hidden="true" />
        <div>Project management arrives in the next release.</div>
        {isSuperAdmin ? (
          <div className="mt-2 small">
            Meanwhile you can <Link href="/admin/users">approve new accounts</Link>.
          </div>
        ) : null}
      </div>
    </div>
  );
}
