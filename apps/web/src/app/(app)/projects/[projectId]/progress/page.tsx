"use client";

import { useParams } from "next/navigation";
import { ProgressView } from "@/components/progressView";

export default function ProjectProgressPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return <ProgressView projectId={projectId} />;
}
