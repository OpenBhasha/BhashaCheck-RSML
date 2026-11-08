"use client";

import {
  changePasswordRequestSchema,
  type User,
  updateMeRequestSchema,
} from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { ApiError } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { meApi } from "@/lib/api/endpoints";
import { ROLE_LABELS } from "@/lib/labels";
import { useSession } from "@/lib/session";

const passwordFormSchema = changePasswordRequestSchema
  .extend({ confirmPassword: z.string() })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match",
  });

function NameForm({ user }: { user: User }) {
  const api = useApi();
  const { setUser } = useSession();
  const toast = useToast();
  const form = useForm({
    resolver: zodResolver(updateMeRequestSchema),
    defaultValues: { name: user.name },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async ({ name }) => {
    try {
      const { user: updated } = await meApi.rename(api, name);
      setUser(updated);
      form.reset({ name: updated.name });
      toast("Name updated.", "success");
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form className="panel" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h3>Account</h3>
      <FormAlert message={errors.root?.message} />
      <Field id="email" label="Email">
        <input id="email" className="form-control" value={user.email} disabled readOnly />
      </Field>
      <Field id="role" label="Role">
        <input
          id="role"
          className="form-control"
          value={ROLE_LABELS[user.role]}
          disabled
          readOnly
        />
      </Field>
      <Field id="name" label="Full name" error={errors.name?.message}>
        <input
          id="name"
          autoComplete="name"
          className={inputClass(errors.name?.message)}
          {...form.register("name")}
        />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={isSubmitting || !isDirty}>
        Save name
      </button>
    </form>
  );
}

function PasswordForm() {
  const api = useApi();
  const toast = useToast();
  const form = useForm({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      const { accessToken } = await meApi.changePassword(api, { currentPassword, newPassword });
      api.setAccessToken(accessToken);
      form.reset();
      toast("Password changed. Other devices have been signed out.", "success");
    } catch (error) {
      if (error instanceof ApiError && error.code === "RULE_VIOLATION") {
        form.setError("currentPassword", { message: error.message });
        return;
      }
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form className="panel" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h3>Change password</h3>
      <FormAlert message={errors.root?.message} />
      <Field id="currentPassword" label="Current password" error={errors.currentPassword?.message}>
        <input
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          className={inputClass(errors.currentPassword?.message)}
          {...form.register("currentPassword")}
        />
      </Field>
      <Field
        id="newPassword"
        label="New password"
        error={errors.newPassword?.message}
        hint="At least 8 characters."
      >
        <input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          className={inputClass(errors.newPassword?.message)}
          {...form.register("newPassword")}
        />
      </Field>
      <Field
        id="confirmPassword"
        label="Confirm new password"
        error={errors.confirmPassword?.message}
      >
        <input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          className={inputClass(errors.confirmPassword?.message)}
          {...form.register("confirmPassword")}
        />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
        Change password
      </button>
    </form>
  );
}

export default function ProfilePage() {
  const { session } = useSession();
  if (session.status !== "signedIn") return null;

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h2>Your profile</h2>
        </div>
      </div>
      <NameForm user={session.user} />
      <PasswordForm />
    </div>
  );
}
