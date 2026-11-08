"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/authCard";
import { homePath, LoadingScreen, Redirect } from "@/components/navigation";
import { useToast } from "@/components/toasts";
import { useSession } from "@/lib/session";

export default function PendingPage() {
  const { session, reload, signOut } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [checking, setChecking] = useState(false);

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedOut") return <Redirect to="/login" />;
  if (session.user.status === "approved") return <Redirect to={homePath(session.user)} />;

  async function checkAgain() {
    setChecking(true);
    try {
      await reload();
    } catch {
      toast("Couldn't reach the server. Try again in a moment.", "error");
    } finally {
      setChecking(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <AuthCard title="Awaiting approval">
      <p className="lead-text">
        Thanks for signing up, {session.user.name}. An administrator needs to approve{" "}
        <strong>{session.user.email}</strong> before you can start. Check back later.
      </p>
      <div className="d-grid gap-2">
        <button
          type="button"
          className="btn btn-primary"
          disabled={checking}
          onClick={() => void checkAgain()}
        >
          {checking ? "Checking…" : "Check again"}
        </button>
        <button
          type="button"
          className="btn btn-outline-secondary"
          onClick={() => void handleSignOut()}
        >
          Sign out
        </button>
      </div>
    </AuthCard>
  );
}
