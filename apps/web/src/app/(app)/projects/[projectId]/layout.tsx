"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { useProject } from "@/lib/queries";

function Tab({ href, label, exact }: { href: string; label: string; exact?: boolean }) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname.startsWith(href);
  return (
    <Link href={href} className={active ? "active" : undefined}>
      {label}
    </Link>
  );
}

export default function ProjectLayout({ children }: { children: ReactNode }) {
  const { projectId } = useParams<{ projectId: string }>();
  const query = useProject(projectId);

  if (query.isPending) return <LoadingScreen label="Loading project…" />;
  if (query.isError) {
    return (
      <div className="page page-wide">
        <div className="alert alert-danger">{errorMessage(query.error)}</div>
      </div>
    );
  }

  const { project } = query.data;
  const base = `/projects/${project.id}`;
  const { taskCounts } = project;

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <Link href="/projects" className="small text-decoration-none">
            <i className="bi bi-arrow-left" aria-hidden="true" /> Projects
          </Link>
          <h2>{project.name}</h2>
          {project.description ? <p>{project.description}</p> : null}
        </div>
        <div className="count-strip">
          <span>
            <strong>{taskCounts.unassigned}</strong> unassigned
          </span>
          <span>
            <strong>{taskCounts.assigned}</strong> assigned
          </span>
          <span>
            <strong>{taskCounts.inProgress}</strong> in progress
          </span>
          <span>
            <strong>{taskCounts.completed}</strong> completed
          </span>
        </div>
      </div>
      <nav className="section-tabs" aria-label="Project sections">
        <Tab href={base} label="Tasks" exact />
        {project.access === "view" ? null : <Tab href={`${base}/progress`} label="Progress" />}
        {project.access === "manage" ? (
          <>
            <Tab href={`${base}/members`} label="Members" />
            <Tab href={`${base}/settings`} label="Settings" />
          </>
        ) : null}
      </nav>
      {children}
    </div>
  );
}
