"use client";

import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { confirmKeyboard, hasKeyboard, onKeyboardChange } from "@/lib/keyboard";
import { AuthCard } from "./authCard";

function LargerScreenNotice() {
  useEffect(() => {
    window.addEventListener("keydown", confirmKeyboard);
    return () => window.removeEventListener("keydown", confirmKeyboard);
  }, []);

  return (
    <AuthCard
      title="Use a larger screen"
      lead="BhashaCheck needs a physical keyboard. Open it on a laptop or desktop computer."
    >
      <p className="alt-action">
        Keyboard attached to this device? Press any letter key to continue.
      </p>
    </AuthCard>
  );
}

export function KeyboardGate({ children }: { children: ReactNode }) {
  const allowed = useSyncExternalStore(onKeyboardChange, hasKeyboard, () => null);

  if (allowed === null) return null;
  return allowed ? children : <LargerScreenNotice />;
}
