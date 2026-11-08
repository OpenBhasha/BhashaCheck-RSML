"use client";

import { homePath, LoadingScreen, Redirect } from "@/components/navigation";
import { useSession } from "@/lib/session";

export default function HomePage() {
  const { session } = useSession();
  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedOut") return <Redirect to="/login" />;
  return <Redirect to={homePath(session.user)} />;
}
