import type { MemberUser, Task } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import Select from "react-select";
import { EditorModal } from "@/app/(app)/tasks/[taskId]/editor/editorModal";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { taskViewersApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import { selectTheme } from "@/lib/selectTheme";
import { taskTitle } from "@/lib/taskText";

type Option = { value: string; label: string; user: MemberUser };

export function ShareTaskModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Option | null>(null);
  const viewers = useQuery({
    queryKey: queryKeys.viewers(task.id),
    queryFn: () => taskViewersApi.list(api, task.id),
  });
  const candidates = useQuery({
    queryKey: queryKeys.viewerCandidates(task.id),
    queryFn: () => taskViewersApi.candidates(api, task.id),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.viewers(task.id) });
  const add = useMutation({
    mutationFn: (userId: string) => taskViewersApi.add(api, task.id, userId),
    onSuccess: async ({ viewer }) => {
      toast(`${viewer.user.name} can now view this task.`, "success");
      setSelected(null);
      await refresh();
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => taskViewersApi.remove(api, task.id, userId),
    onSuccess: refresh,
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const options: Option[] = (candidates.data?.users ?? []).map((user) => ({
    value: user.id,
    label: `${user.name} (${user.email})`,
    user,
  }));
  const current = viewers.data?.viewers ?? [];

  return (
    <EditorModal title={`Share “${taskTitle(task)}”`} onClose={onClose}>
      <p className="muted small">
        Viewers can play the audio, read and download the transcript and see its history. They
        can&apos;t change anything.
      </p>
      <div className="add-member-row mb-3">
        <Select<Option>
          className="flex-grow-1"
          aria-label="Person to share with"
          placeholder="Search by name or email…"
          options={options}
          value={selected}
          onChange={setSelected}
          isLoading={candidates.isPending}
          theme={selectTheme}
          menuPosition="fixed"
        />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!selected || add.isPending}
          onClick={() => selected && add.mutate(selected.value)}
        >
          Share
        </button>
      </div>
      {viewers.isError ? (
        <div className="alert alert-danger">{errorMessage(viewers.error)}</div>
      ) : null}
      {viewers.isSuccess && current.length === 0 ? (
        <p className="muted small mb-0">Not shared with anyone yet.</p>
      ) : null}
      <ul className="viewer-list">
        {current.map(({ user }) => (
          <li key={user.id}>
            <div>
              <div>{user.name}</div>
              <div className="small muted">{user.email}</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              title="Remove access"
              aria-label={`Remove ${user.name}`}
              disabled={remove.isPending}
              onClick={() => remove.mutate(user.id)}
            >
              <i className="bi bi-x-lg" />
            </button>
          </li>
        ))}
      </ul>
    </EditorModal>
  );
}
