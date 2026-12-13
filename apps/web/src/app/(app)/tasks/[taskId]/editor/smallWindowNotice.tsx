import Link from "next/link";
import { Brand } from "@/components/brand";

export function SmallWindowNotice({ projectId }: { projectId: string }) {
  return (
    <div className="small-window center-screen">
      <div className="auth-card">
        <Brand />
        <h1>Use a larger screen</h1>
        <p className="lead-text">
          This window is too small to show the text boxes. Make it bigger or zoom out.
        </p>
        <p className="alt-action">
          <Link href={`/projects/${projectId}`}>Back to the project</Link>
        </p>
      </div>
    </div>
  );
}
