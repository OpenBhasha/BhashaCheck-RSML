import type { Member, Task } from "@bhashacheck/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";

const UNASSIGN = "none";

type Role = "annotator" | "reviewer";

const ELIGIBLE: Record<Role, (task: Task) => boolean> = {
  annotator: (task) => task.stage === "transcription" && task.status !== "completed",
  reviewer: (task) => task.status !== "completed",
};

function count(tasks: number): string {
  return `${tasks} task${tasks === 1 ? "" : "s"}`;
}

export function BulkAssignBar({
  projectId,
  selected,
  total,
  annotators,
  reviewers,
  onSelectAll,
  onClear,
}: {
  projectId: string;
  selected: readonly Task[];
  total: number;
  annotators: Member[];
  reviewers: Member[];
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const assign = useMutation({
    mutationFn: async ({ role, userId }: { role: Role; userId: string | null }) => {
      const eligible = selected.filter(ELIGIBLE[role]);
      const send = role === "annotator" ? tasksApi.assign : tasksApi.assignReviewer;
      const failures: unknown[] = [];
      for (const task of eligible) {
        await send(api, task.id, userId).catch((error: unknown) => failures.push(error));
      }
      return {
        done: eligible.length - failures.length,
        skipped: selected.length - eligible.length,
        failures,
      };
    },
    onSuccess: async ({ done, skipped, failures }) => {
      const notes = [
        `Updated ${count(done)}.`,
        skipped ? `${count(skipped)} skipped: past that stage.` : "",
        failures.length ? `${failures.length} failed: ${errorMessage(failures[0])}` : "",
      ];
      toast(notes.filter(Boolean).join(" "), failures.length ? "error" : "success");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
      ]);
    },
  });

  const picker = (role: Role, people: Member[]) => (
    <select
      className="form-select form-select-sm"
      aria-label={`Assign ${role} to selected tasks`}
      value=""
      disabled={assign.isPending}
      onChange={(event) => {
        const value = event.target.value;
        assign.mutate({ role, userId: value === UNASSIGN ? null : value });
      }}
    >
      <option value="" disabled>
        Assign {role}…
      </option>
      <option value={UNASSIGN}>Unassigned</option>
      {people.map((member) => (
        <option key={member.user.id} value={member.user.id}>
          {member.user.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="bulk-assign">
      <span className="small fw-semibold" role="status">
        {count(selected.length)} selected
      </span>
      {selected.length < total ? (
        <button type="button" className="btn btn-link btn-sm p-0" onClick={onSelectAll}>
          Select all {total}
        </button>
      ) : null}
      <button type="button" className="btn btn-link btn-sm p-0" onClick={onClear}>
        Clear
      </button>
      {picker("annotator", annotators)}
      {picker("reviewer", reviewers)}
    </div>
  );
}
