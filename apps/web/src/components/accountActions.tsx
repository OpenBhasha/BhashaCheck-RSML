"use client";

import type { User } from "@bhashacheck/contracts";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "@/lib/api/context";
import { usersApi } from "@/lib/api/endpoints";
import { openViewOf } from "@/lib/viewing";
import { errorMessage } from "./forms";
import { type PasswordLink, PasswordLinkModal } from "./passwordLinkModal";
import { useToast } from "./toasts";

export function AccountActions({
  user,
  canView,
}: {
  user: Pick<User, "id" | "name">;
  canView: boolean;
}) {
  const api = useApi();
  const toast = useToast();
  const [link, setLink] = useState<PasswordLink | null>(null);
  const onError = (error: unknown) => toast(errorMessage(error), "error");

  const reset = useMutation({
    mutationFn: () => usersApi.createResetLink(api, user.id),
    onSuccess: ({ token, expiresAt }) =>
      setLink({
        name: user.name,
        url: `${window.location.origin}/reset-password#${token}`,
        expiresAt,
      }),
    onError,
  });
  const view = useMutation({
    mutationFn: () => usersApi.viewAs(api, user.id),
    onSuccess: () => openViewOf(user.id),
    onError,
  });

  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        disabled={reset.isPending}
        onClick={() => reset.mutate()}
      >
        Reset password
      </button>
      {canView ? (
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={view.isPending}
          onClick={() => view.mutate()}
        >
          View as
        </button>
      ) : null}
      {link ? <PasswordLinkModal link={link} onClose={() => setLink(null)} /> : null}
    </>
  );
}
