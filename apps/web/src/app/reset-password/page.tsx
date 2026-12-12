"use client";

import { newPasswordSchema } from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/authCard";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { homePath, LoadingScreen } from "@/components/navigation";
import { useApi } from "@/lib/api/context";
import { authApi } from "@/lib/api/endpoints";
import { useSession } from "@/lib/session";

const formSchema = z.object({ newPassword: newPasswordSchema });

function onHashChange(notify: () => void): () => void {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function useResetToken(): string | null {
  return useSyncExternalStore(
    onHashChange,
    () => window.location.hash.slice(1),
    () => null,
  );
}

function ResetForm({ token, email }: { token: string; email: string }) {
  const { resetPassword } = useSession();
  const router = useRouter();
  const [shown, setShown] = useState(false);
  const form = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { newPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ newPassword }) => {
    try {
      const user = await resetPassword({ token, newPassword });
      router.replace(homePath(user));
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate>
      <FormAlert message={errors.root?.message} />
      <Field id="email" label="Email">
        <input
          id="email"
          type="email"
          autoComplete="username"
          className="form-control"
          value={email}
          readOnly
        />
      </Field>
      <Field id="newPassword" label="New password" error={errors.newPassword?.message}>
        <input
          id="newPassword"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          autoFocus
          className={inputClass(errors.newPassword?.message)}
          {...form.register("newPassword")}
        />
      </Field>
      <label className="form-check mb-3">
        <input
          type="checkbox"
          className="form-check-input"
          checked={shown}
          onChange={(event) => setShown(event.target.checked)}
        />
        <span className="form-check-label">Show password</span>
      </label>
      <button type="submit" className="btn btn-primary w-100" disabled={isSubmitting}>
        {isSubmitting ? "Saving…" : "Set password and sign in"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  const api = useApi();
  const token = useResetToken();
  const owner = useQuery({
    queryKey: ["password-reset", token],
    queryFn: () => authApi.resetOwner(api, token ?? ""),
    enabled: Boolean(token),
    staleTime: Infinity,
    retry: false,
  });

  if (token === null || (token && owner.isPending)) return <LoadingScreen />;

  return (
    <AuthCard title="Set a new password" lead={owner.data ? owner.data.name : undefined}>
      {owner.data ? (
        <ResetForm token={token} email={owner.data.email} />
      ) : (
        <>
          <FormAlert
            message={
              owner.error
                ? errorMessage(owner.error)
                : "This page needs a reset link from your admin"
            }
          />
          <p className="alt-action">
            <Link href="/login">Sign in</Link>
          </p>
        </>
      )}
    </AuthCard>
  );
}
