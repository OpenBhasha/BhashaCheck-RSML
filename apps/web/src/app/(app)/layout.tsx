"use client";

import { ViewingBanner } from "@/components/viewingBanner";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/appHeader";
import { LoadingScreen, Redirect } from "@/components/navigation";
import { useSession } from "@/lib/session";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  const { session } = useSession();
  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedOut") return <Redirect to="/login" />;
  if (session.user.status !== "approved") return <Redirect to="/pending" />;

  return (
    <>
      <ViewingBanner user={session.user} />
      <AppHeader user={session.user} />
      <main>{children}</main>
    </>
  );
}
