import type { ReactNode } from "react";
import { Brand } from "./brand";

export function AuthCard({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <main className="center-screen">
      <div className="auth-card">
        <Brand />
        <h1>{title}</h1>
        {lead ? <p className="lead-text">{lead}</p> : null}
        {children}
      </div>
    </main>
  );
}
