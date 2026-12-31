import type { MemberUser, Task, TaskPerson, TaskRole } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import Select from "react-select";
import { EditorModal } from "@/app/(app)/tasks/[taskId]/editor/editorModal";
import { errorMessage } from "@/components/forms";
import { isComplete, PeopleRows, type PersonDraft } from "@/components/peopleRows";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { taskViewersApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/queries";
import { selectTheme } from "@/lib/selectTheme";
import { taskTitle } from "@/lib/taskText";

type Option = { value: string; label: string; user: MemberUser };

function toOption(user: MemberUser): Option {
  return { value: user.id, label: `${user.name} (${user.email})`, user };
}

function toPerson({ user, access, roles }: PersonDraft): TaskPerson {
  return access === "edit"
    ? { userId: user.id, access, roles }
    : { userId: user.id, access: "view" };
}

export function ShareTaskModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<PersonDraft[]>([]);
  const viewers = useQuery({
    queryKey: queryKeys.viewers(task.id),
    queryFn: () => taskViewersApi.list(api, task.id),
  });
  const candidates = useQuery({
    queryKey: queryKeys.viewerCandidates(task.id),
    queryFn: () => taskViewersApi.candidates(api, task.id),
  });
  const add = useMutation({
    mutationFn: (people: TaskPerson[]) => taskViewersApi.addPeople(api, task.id, people),
    onSuccess: async (_result, people) => {
      toast(people.length === 1 ? "Added 1 person." : `Added ${people.length} people.`, "success");
      setDrafts([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.task(task.id) }),
        queryClient.invalidateQueries({ queryKey: ["projects", task.projectId] }),
      ]);
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => taskViewersApi.remove(api, task.id, userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.viewers(task.id) }),
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const holder = { annotator: task.assignee, reviewer: task.reviewer };
  const locked = {
    annotator: task.stage !== "transcription",
    reviewer: task.status === "completed",
  };
  const takenByAnother = (person: PersonDraft, role: TaskRole) =>
    drafts.some(
      (other) =>
        other.user.id !== person.user.id && other.access === "edit" && other.roles.includes(role),
    );
  const replaced = (person: PersonDraft) => {
    if (person.access !== "edit") return null;
    const names = person.roles.flatMap((role) => {
      const current = holder[role];
      return current && current.id !== person.user.id ? [`${current.name} as ${role}`] : [];
    });
    return names.length > 0 ? `Replaces ${names.join(" and ")}.` : null;
  };
  const current = viewers.data?.viewers ?? [];

  return (
    <EditorModal title={`Share “${taskTitle(task)}”`} className="share-modal" onClose={onClose}>
      <p className="muted small">
        A task has one annotator and one reviewer, and any number of viewers. Viewers can play the
        audio, read and download the transcript and see its history.
      </p>
      <Select<Option, true>
        isMulti
        className="mb-2"
        aria-label="People to add"
        placeholder="Search by name or email…"
        options={(candidates.data?.users ?? []).map(toOption)}
        value={drafts.map((draft) => toOption(draft.user))}
        onChange={(chosen) =>
          setDrafts(
            chosen.map(
              ({ user }) =>
                drafts.find((draft) => draft.user.id === user.id) ?? {
                  user,
                  access: "view",
                  roles: [],
                },
            ),
          )
        }
        closeMenuOnSelect={false}
        isLoading={candidates.isPending}
        theme={selectTheme}
        menuPortalTarget={document.body}
        styles={{ menuPortal: (base) => ({ ...base, zIndex: 90 }) }}
      />
      <PeopleRows
        people={drafts}
        choices={(user) => (user.role === "annotator" ? ["view", "edit"] : ["view"])}
        roleDisabled={(person, role) => locked[role] || takenByAnother(person, role)}
        note={replaced}
        onChange={(next) =>
          setDrafts(drafts.map((draft) => (draft.user.id === next.user.id ? next : draft)))
        }
      />
      {drafts.length > 0 ? (
        <button
          type="button"
          className="btn btn-primary btn-sm mb-3"
          disabled={add.isPending || !drafts.every(isComplete)}
          onClick={() => add.mutate(drafts.map(toPerson))}
        >
          Add {drafts.length === 1 ? "1 person" : `${drafts.length} people`}
        </button>
      ) : null}
      <div className="small mb-2">
        Annotator: {task.assignee?.name ?? "not assigned"} · Reviewer:{" "}
        {task.reviewer?.name ?? "not assigned"}
      </div>
      {viewers.isError ? (
        <div className="alert alert-danger">{errorMessage(viewers.error)}</div>
      ) : null}
      {viewers.isSuccess && current.length === 0 ? (
        <p className="muted small mb-0">No viewers yet.</p>
      ) : null}
      <ul className="viewer-list">
        {current.map(({ user }) => (
          <li key={user.id}>
            <div>
              <div>{user.name}</div>
              <div className="small muted">{user.email} · View only</div>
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
