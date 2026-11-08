"use client";

import { createContext, type ReactNode, useCallback, useContext, useState } from "react";

export type ToastKind = "info" | "success" | "warn" | "error";

type Toast = { id: number; message: string; kind: ToastKind };

type ToastValue = (message: string, kind?: ToastKind) => void;

const ToastContext = createContext<ToastValue | null>(null);

const DISMISS_AFTER_MS: Record<ToastKind, number> = {
  info: 5000,
  success: 5000,
  warn: 7000,
  error: 9000,
};

let nextToastId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback<ToastValue>(
    (message, kind = "info") => {
      const id = nextToastId++;
      setToasts((current) => [...current, { id, message, kind }]);
      setTimeout(() => dismiss(id), DISMISS_AFTER_MS[kind]);
    },
    [dismiss],
  );

  return (
    <ToastContext value={push}>
      {children}
      <div className="toast-area" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`app-toast toast-${toast.kind}`}>
            <span>{toast.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
              &times;
            </button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastValue {
  const push = useContext(ToastContext);
  if (!push) throw new Error("useToast must be used inside <ToastProvider>");
  return push;
}
