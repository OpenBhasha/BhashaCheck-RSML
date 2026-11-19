"use client";

import { useParams } from "next/navigation";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { useTask } from "@/lib/queries";
import { useSession } from "@/lib/session";
import { TaskEditor } from "./editor/taskEditor";

export default function TaskPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const query = useTask(taskId);
  const { session } = useSession();

  if (query.isPending || session.status !== "signedIn") {
    return <LoadingScreen label="Loading task…" />;
  }
  if (query.isError) {
    return (
      <div className="page">
        <div className="alert alert-danger">{errorMessage(query.error)}</div>
      </div>
    );
  }

  return <TaskEditor key={taskId} detail={query.data} userId={session.user.id} />;
}
