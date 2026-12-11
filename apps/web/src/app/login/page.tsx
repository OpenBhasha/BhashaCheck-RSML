"use client";

import { loginRequestSchema } from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { AuthCard } from "@/components/authCard";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { homePath, LoadingScreen, Redirect } from "@/components/navigation";
import { useSession } from "@/lib/session";

export default function LoginPage() {
  const { session, signIn } = useSession();
  const router = useRouter();
  const form = useForm({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  if (session.status === "loading") return <LoadingScreen />;
  if (session.status === "signedIn") return <Redirect to={homePath(session.user)} />;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const user = await signIn(values);
      router.replace(homePath(user));
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <AuthCard title="Sign in" lead="Annotate speech recordings in RSML.">
      <form onSubmit={(event) => void onSubmit(event)} noValidate>
        <FormAlert message={errors.root?.message} />
        <Field id="email" label="Email" error={errors.email?.message}>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className={inputClass(errors.email?.message)}
            {...form.register("email")}
          />
        </Field>
        <Field id="password" label="Password" error={errors.password?.message}>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className={inputClass(errors.password?.message)}
            {...form.register("password")}
          />
        </Field>
        <button type="submit" className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="alt-action">
        New here? <Link href="/register">Create an account</Link>
      </p>
      <p className="alt-action">
        <Link href="/docs">API docs</Link>
      </p>
    </AuthCard>
  );
}
