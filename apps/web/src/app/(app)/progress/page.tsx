"use client";

import { ProgressView } from "@/components/progressView";

export default function ProgressPage() {
  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <h2>Progress</h2>
          <p>Work done across projects.</p>
        </div>
      </div>
      <ProgressView />
    </div>
  );
}
