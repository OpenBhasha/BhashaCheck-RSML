import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "API docs · BhashaCheck" };

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <main className="page docs">
      <header className="docs-header">
        <Brand />
        <nav>
          <Link href="/docs">Guide</Link>
          <Link href="/docs/reference">Reference</Link>
          <a href="/docs/openapi.json">OpenAPI</a>
        </nav>
      </header>
      {children}
    </main>
  );
}
