"use client";

import type { User } from "@bhashacheck/contracts";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function LoadingScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="loading-screen">
      <span className="spinner-border spinner-border-sm" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return <LoadingScreen />;
}

export function homePath(user: User): string {
  return user.status === "approved" ? "/projects" : "/pending";
}
