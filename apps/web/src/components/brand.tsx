import { BHASHACHECK_VERSION } from "@bhashacheck/contracts";
import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="BhashaCheck home">
      <i className="bi bi-soundwave" aria-hidden="true" />
      <div>
        <strong>BhashaCheck</strong>
        <span className="app-version">v{BHASHACHECK_VERSION}</span>
        <div className="tagline">RSML Annotation Platform</div>
      </div>
    </Link>
  );
}
