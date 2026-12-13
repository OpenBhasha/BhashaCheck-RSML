import type { ReactNode } from "react";
import { KeyboardGate } from "@/components/keyboardGate";

export default function TaskLayout({ children }: { children: ReactNode }) {
  return <KeyboardGate>{children}</KeyboardGate>;
}
