"use client";

import type { AssignableRole, Member, MemberRole, MemberUser } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import Select from "react-select";
import { AccountActions } from "@/components/accountActions";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { projectsApi } from "@/lib/api/endpoints";
import { MEMBER_ROLE_LABELS } from "@/lib/labels";
import { queryKeys, useProject, useProjectMembers } from "@/lib/queries";
import { selectTheme } from "@/lib/selectTheme";
import { useSession } from "@/lib/session";

type CandidateOption = { value: string; label: string; user: MemberUser };

const ROLE_CHOICES = {
  annotator: { label: "Annotators", roles: ["annotator"], account: "annotator" },
  reviewer: { label: "Reviewers", roles: ["reviewer"], account: "annotator" },
  both: {
    label: "Annotators and reviewers",
    roles: ["annotator", "reviewer"],
    account: "annotator",
  },
  admin: { label: "Admins", roles: ["admin"], account: "admin" },
} satisfies Record<string, { label: string; roles: MemberRole[]; account: AssignableRole }>;

type RoleChoice = keyof typeof ROLE_CHOICES;

const WORK_ROLES = ["annotator", "reviewer"] as const;

function parseRoleChoice(value: string): RoleChoice {
  return value === "admin" || value === "reviewer" || value === "both" ? value : "annotator";
}

function AddMember({ projectId, canAddAdmins }: { projectId: string; canAddAdmins: boolean }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<RoleChoice>("annotator");
  const [selected, setSelected] = useState<CandidateOption | null>(null);
  const { roles, account: accountRole } = ROLE_CHOICES[choice];
  const candidates = useQuery({
    queryKey: queryKeys.candidates(projectId, accountRole),
    queryFn: () => projectsApi.candidates(api, projectId, accountRole),
  });
  const add = useMutation({
    mutationFn: (userId: string) => projectsApi.addMember(api, projectId, { userId, roles }),
    onSuccess: async ({ member }) => {
      toast(`${member.user.name} joined the project.`, "success");
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const options: CandidateOption[] = (candidates.data?.users ?? []).map((user) => ({
    value: user.id,
    label: `${user.name} (${user.email})`,
    user,
  }));

  return (
    <div className="panel mb-3">
      <h3>Add people</h3>
      <div className="add-member-row">
        <select
          className="form-select"
          aria-label="Role to add"
          value={choice}
          onChange={(event) => {
            setChoice(parseRoleChoice(event.target.value));
            setSelected(null);
          }}
        >
          {(Object.keys(ROLE_CHOICES) as RoleChoice[])
            .filter((key) => canAddAdmins || key !== "admin")
            .map((key) => (
              <option key={key} value={key}>
                {ROLE_CHOICES[key].label}
              </option>
            ))}
        </select>
        <div className="flex-grow-1">
          <Select<CandidateOption>
            inputId="member-search"
            aria-label="Search people"
            options={options}
            value={selected}
            onChange={setSelected}
            isLoading={candidates.isPending}
            placeholder={`Search approved ${accountRole === "admin" ? "admins" : "annotator accounts"}…`}
            noOptionsMessage={() => "Nobody left to add"}
            theme={selectTheme}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!selected || add.isPending}
          onClick={() => selected && add.mutate(selected.value)}
        >
          Add
        </button>
      </div>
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
        {member.roles.includes("admin") ? (
          MEMBER_ROLE_LABELS.admin
        ) : (
          <div className="d-flex gap-3">
            {WORK_ROLES.map((role) => {
              const held = member.roles.includes(role);
              return (
                <label key={role} className="form-check mb-0">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={held}
                    disabled={busy || (held && member.roles.length === 1)}
                    onChange={() =>
                      onRoles(
                        member,
                        held
                          ? member.roles.filter((other) => other !== role)
                          : [...member.roles, role],
                      )
                    }
                  />
                  <span className="form-check-label">{MEMBER_ROLE_LABELS[role]}</span>
                </label>
              );
            })}
          </div>
        )}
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

  if (!project.data) return <LoadingScreen />;
  if (!manage) return <div className="panel empty-state">Only project admins can see members.</div>;
  if (members.isPending) return <LoadingScreen label="Loading members…" />;
  if (members.isError)
    return <div className="alert alert-danger">{errorMessage(members.error)}</div>;

  return (
    <>
      <AddMember projectId={projectId} canAddAdmins={isSuperAdmin} />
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
                <th>Role</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {members.data.members.map((member) => (
                <MemberRow
                  key={member.user.id}
                  member={member}
                  removable={isSuperAdmin || !member.roles.includes("admin")}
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
    </>
  );
}
