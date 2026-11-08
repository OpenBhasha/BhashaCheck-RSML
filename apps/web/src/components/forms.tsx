import type { ReactNode } from "react";
import { ApiError } from "@/lib/api/client";

export function inputClass(error: string | undefined, base = "form-control"): string {
  return error ? `${base} is-invalid` : base;
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-3">
      <label className="form-label small fw-semibold" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? <div className="invalid-feedback d-block">{error}</div> : null}
      {hint && !error ? <div className="form-text">{hint}</div> : null}
    </div>
  );
}

export function FormAlert({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <div className="alert alert-danger py-2 small" role="alert">
      {message}
    </div>
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
