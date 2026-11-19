"use client";

import type { AssignableRole, Member, MemberRole, MemberUser } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import Select from "react-select";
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

const ACCOUNT_ROLE: Record<MemberRole, AssignableRole> = {
  admin: "admin",
  annotator: "annotator",
  reviewer: "annotator",
};

function parseMemberRole(value: string): MemberRole {
  return value === "admin" || value === "reviewer" ? value : "annotator";
}

function AddMember({ projectId, canAddAdmins }: { projectId: string; canAddAdmins: boolean }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<MemberRole>("annotator");
  const [selected, setSelected] = useState<CandidateOption | null>(null);
  const accountRole = ACCOUNT_ROLE[role];
  const candidates = useQuery({
    queryKey: queryKeys.candidates(projectId, accountRole),
    queryFn: () => projectsApi.candidates(api, projectId, accountRole),
  });
  const add = useMutation({
    mutationFn: (userId: string) => projectsApi.addMember(api, projectId, { userId, role }),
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
          value={role}
          onChange={(event) => {
            setRole(parseMemberRole(event.target.value));
            setSelected(null);
          }}
        >
          <option value="annotator">Annotators</option>
          <option value="reviewer">Reviewers</option>
          {canAddAdmins ? <option value="admin">Admins</option> : null}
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
  onRemove,
}: {
  member: Member;
  removable: boolean;
  onRemove: (member: Member) => void;
}) {
  return (
    <tr>
      <td>
        <div className="fw-semibold">{member.user.name}</div>
        <div className="small muted">{member.user.email}</div>
      </td>
      <td>{MEMBER_ROLE_LABELS[member.role]}</td>
      <td className="small muted">{new Date(member.addedAt).toLocaleDateString()}</td>
      <td>
        <div className="row-actions">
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
                  removable={isSuperAdmin || member.role !== "admin"}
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
