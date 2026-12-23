"use client";

import type { AddMembersRequest, Member, MemberRole, MemberUser } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import Select from "react-select";
import { AccountActions } from "@/components/accountActions";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import {
  type AccessChoice,
  isComplete,
  PeopleRows,
  type PersonDraft,
} from "@/components/peopleRows";
import { Pagination, usePagination } from "@/components/pagination";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { projectsApi } from "@/lib/api/endpoints";
import { MEMBER_ROLE_LABELS } from "@/lib/labels";
import { queryKeys, useProject, useProjectMembers } from "@/lib/queries";
import { selectTheme } from "@/lib/selectTheme";
import { useSession } from "@/lib/session";

type CandidateOption = { value: string; label: string; user: MemberUser };

const WORK_ROLES = ["annotator", "reviewer"] as const;

function toOption(user: MemberUser): CandidateOption {
  return { value: user.id, label: `${user.name} (${user.email})`, user };
}

function newDraft(user: MemberUser): PersonDraft {
  return user.role === "annotator"
    ? { user, access: "edit", roles: ["annotator"] }
    : { user, access: "view", roles: [] };
}

function rolesFor({ access, roles }: PersonDraft): MemberRole[] {
  if (access === "admin") return ["admin"];
  return access === "view" ? ["viewer"] : roles;
}

function AddMembers({ projectId, canAddAdmins }: { projectId: string; canAddAdmins: boolean }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<PersonDraft[]>([]);
  const candidates = useQuery({
    queryKey: queryKeys.candidates(projectId),
    queryFn: () => projectsApi.candidates(api, projectId),
  });
  const add = useMutation({
    mutationFn: (members: AddMembersRequest["members"]) =>
      projectsApi.addMembers(api, projectId, { members }),
    onSuccess: async ({ members }) => {
      toast(
        members.length === 1
          ? "1 person joined the project."
          : `${members.length} people joined the project.`,
        "success",
      );
      setDrafts([]);
      await queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const choices = (user: MemberUser): AccessChoice[] => {
    if (user.role === "annotator") return ["edit", "view"];
    return canAddAdmins ? ["view", "admin"] : ["view"];
  };

  return (
    <div className="panel mb-3">
      <h3>Add people</h3>
      <p className="muted small">
        People who can edit work on the tasks assigned to them. View only members see every task and
        change nothing.
      </p>
      <Select<CandidateOption, true>
        isMulti
        inputId="member-search"
        className="mb-2"
        aria-label="Search people"
        options={(candidates.data?.users ?? []).map(toOption)}
        value={drafts.map((draft) => toOption(draft.user))}
        onChange={(chosen) =>
          setDrafts(
            chosen.map(
              ({ user }) => drafts.find((draft) => draft.user.id === user.id) ?? newDraft(user),
            ),
          )
        }
        closeMenuOnSelect={false}
        isLoading={candidates.isPending}
        placeholder="Search approved accounts by name or email…"
        noOptionsMessage={() => "Nobody left to add"}
        theme={selectTheme}
      />
      <PeopleRows
        people={drafts}
        choices={choices}
        onChange={(next) =>
          setDrafts(drafts.map((draft) => (draft.user.id === next.user.id ? next : draft)))
        }
      />
      {drafts.length > 0 ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={add.isPending || !drafts.every(isComplete)}
          onClick={() =>
            add.mutate(drafts.map((draft) => ({ userId: draft.user.id, roles: rolesFor(draft) })))
          }
        >
          Add {drafts.length === 1 ? "1 person" : `${drafts.length} people`}
        </button>
      ) : null}
    </div>
  );
}

function MemberAccess({
  member,
  busy,
  onRoles,
}: {
  member: Member;
  busy: boolean;
  onRoles: (member: Member, roles: MemberRole[]) => void;
}) {
  if (member.user.role === "super_admin") return "Super admin";
  if (member.roles.includes("admin")) return MEMBER_ROLE_LABELS.admin;
  const works = WORK_ROLES.some((role) => member.roles.includes(role));
  const viewsAll = member.roles.includes("viewer");
  return (
    <div className="d-flex flex-wrap align-items-center gap-3">
      <select
        className="form-select form-select-sm w-auto"
        aria-label={`Access for ${member.user.name}`}
        value={works ? "edit" : "view"}
        disabled={busy || member.user.role !== "annotator"}
        onChange={(event) =>
          onRoles(member, event.target.value === "edit" ? ["annotator"] : ["viewer"])
        }
      >
        <option value="edit">Can edit</option>
        <option value="view">View only</option>
      </select>
      {WORK_ROLES.map((role) => {
        const held = member.roles.includes(role);
        return (
          <label key={role} className="form-check mb-0">
            <input
              type="checkbox"
              className="form-check-input"
              checked={held}
              disabled={busy || !works || (held && member.roles.length === 1)}
              onChange={() =>
                onRoles(
                  member,
                  held ? member.roles.filter((other) => other !== role) : [...member.roles, role],
                )
              }
            />
            <span className="form-check-label">{MEMBER_ROLE_LABELS[role]}</span>
          </label>
        );
      })}
      {works && viewsAll ? <span className="small muted">Also sees every task</span> : null}
    </div>
  );
}

function MemberRow({
  member,
  removable,
  managesAccount,
  busy,
  onRoles,
  onRemove,
}: {
  member: Member;
  removable: boolean;
  managesAccount: boolean;
  busy: boolean;
  onRoles: (member: Member, roles: MemberRole[]) => void;
  onRemove: (member: Member) => void;
}) {
  return (
    <tr>
      <td>
        <div className="fw-semibold">{member.user.name}</div>
        <div className="small muted">{member.user.email}</div>
      </td>
      <td>
        <MemberAccess member={member} busy={busy} onRoles={onRoles} />
      </td>
      <td className="small muted">{new Date(member.addedAt).toLocaleDateString()}</td>
      <td>
        <div className="row-actions">
          {managesAccount ? <AccountActions user={member.user} canView /> : null}
          {removable ? (
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              onClick={() => onRemove(member)}
            >
              Remove
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

export default function ProjectMembersPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const project = useProject(projectId);
  const manage = project.data?.project.access === "manage";
  const members = useProjectMembers(projectId, manage);
  const userId = session.status === "signedIn" ? session.user.id : null;
  const isSuperAdmin = session.status === "signedIn" && session.user.role === "super_admin";

  const remove = useMutation({
    mutationFn: (member: Member) => projectsApi.removeMember(api, projectId, member.user.id),
    onSuccess: async ({ unassignedTasks }, member) => {
      const detail = unassignedTasks
        ? ` ${unassignedTasks} unfinished task${unassignedTasks === 1 ? " was" : "s were"} unassigned.`
        : "";
      toast(`${member.user.name} left the project.${detail}`, "success");
      await queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const changeRoles = useMutation({
    mutationFn: ({ member, roles }: { member: Member; roles: MemberRole[] }) =>
      projectsApi.updateMember(api, projectId, member.user.id, { roles }),
    onSuccess: async ({ unassignedTasks }, { member }) => {
      const detail = unassignedTasks
        ? ` ${unassignedTasks} unfinished task${unassignedTasks === 1 ? " was" : "s were"} unassigned.`
        : "";
      toast(`Updated ${member.user.name}'s roles.${detail}`, "success");
      await queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const paging = usePagination(members.data?.members ?? []);

  if (!project.data) return <LoadingScreen />;
  if (!manage) return <div className="panel empty-state">Only project admins can see members.</div>;
  if (members.isPending) return <LoadingScreen label="Loading members…" />;
  if (members.isError)
    return <div className="alert alert-danger">{errorMessage(members.error)}</div>;

  return (
    <>
      <AddMembers projectId={projectId} canAddAdmins={isSuperAdmin} />
      {members.data.members.length === 0 ? (
        <div className="panel empty-state">
          <i className="bi bi-people" aria-hidden="true" />
          No members yet.
        </div>
      ) : (
        <div className="panel-table">
          <table className="table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Access and roles</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paging.rows.map((member) => (
                <MemberRow
                  key={member.user.id}
                  member={member}
                  removable={
                    member.user.role !== "super_admin" &&
                    (isSuperAdmin || !member.roles.includes("admin"))
                  }
                  managesAccount={
                    member.user.id !== userId && (isSuperAdmin || !member.roles.includes("admin"))
                  }
                  busy={changeRoles.isPending}
                  onRoles={(target, roles) => changeRoles.mutate({ member: target, roles })}
                  onRemove={(target) => {
                    const message = `Remove ${target.user.name} from this project? Their unfinished tasks will be unassigned.`;
                    if (window.confirm(message)) remove.mutate(target);
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination paging={paging} />
    </>
  );
}
