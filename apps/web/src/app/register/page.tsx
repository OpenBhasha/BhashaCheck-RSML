"use client";

import { registerRequestSchema } from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/authCard";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { homePath, LoadingScreen, Redirect } from "@/components/navigation";
import { ApiError } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { authApi } from "@/lib/api/endpoints";
import { useSession } from "@/lib/session";

const registerFormSchema = registerRequestSchema
  .extend({ confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match",
  });

export default function RegisterPage() {
  const api = useApi();
  const { session, signIn } = useSession();
  const router = useRouter();
  const form = useForm({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedIn") return <Redirect to={homePath(session.user)} />;

  const onSubmit = form.handleSubmit(async ({ name, email, password }) => {
    try {
      await authApi.register(api, { name, email, password });
      const user = await signIn({ email, password });
      router.replace(homePath(user));
    } catch (error) {
      if (error instanceof ApiError && error.code === "CONFLICT") {
        form.setError("email", { message: error.message });
        return;
      }
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <AuthCard
      title="Create an account"
      lead="An administrator approves new accounts before you can start annotating."
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate>
        <FormAlert message={errors.root?.message} />
        <Field id="name" label="Full name" error={errors.name?.message}>
          <input
            id="name"
            autoComplete="name"
            className={inputClass(errors.name?.message)}
            {...form.register("name")}
          />
        </Field>
        <Field id="email" label="Email" error={errors.email?.message}>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className={inputClass(errors.email?.message)}
            {...form.register("email")}
          />
        </Field>
        <Field
          id="password"
          label="Password"
          error={errors.password?.message}
          hint="At least 8 characters."
        >
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            className={inputClass(errors.password?.message)}
            {...form.register("password")}
          />
        </Field>
        <Field
          id="confirmPassword"
          label="Confirm password"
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
        <button type="submit" className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="alt-action">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </AuthCard>
  );
}
