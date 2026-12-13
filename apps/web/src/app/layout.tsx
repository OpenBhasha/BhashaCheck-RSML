import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.min.css";
import "@/styles/app.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { KeyboardGate } from "@/components/keyboardGate";
import { Providers } from "./providers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "BhashaCheck",
  description: "RSML speech annotation platform",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const apiUrl = process.env.API_PUBLIC_URL ?? "http://localhost:4000";
  return (
    <html lang="en">
      <body>
        <Providers apiUrl={apiUrl}>
          <KeyboardGate>{children}</KeyboardGate>
        </Providers>
      </body>
    </html>
  );
}
