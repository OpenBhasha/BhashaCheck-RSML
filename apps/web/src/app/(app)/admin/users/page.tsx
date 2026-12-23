"use client";

import { type User, USER_ROLES, type UserRole } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountActions } from "@/components/accountActions";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { Pagination, usePagination } from "@/components/pagination";
import { useToast } from "@/components/toasts";
import type { ApiClient } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { usersApi } from "@/lib/api/endpoints";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/labels";
import { useSession } from "@/lib/session";

type Filter = "pending" | "all";

type UserAction =
  | { kind: "approve"; role: UserRole }
  | { kind: "reject" }
  | { kind: "deactivate" }
  | { kind: "reactivate" }
  | { kind: "changeRole"; role: UserRole };

const ACTION_MESSAGES: Record<UserAction["kind"], (user: User) => string> = {
  approve: (user) => `${user.name} can now sign in.`,
  reject: (user) => `${user.name}'s request was rejected.`,
  deactivate: (user) => `${user.name} has been deactivated and signed out.`,
  reactivate: (user) => `${user.name} has been reactivated.`,
  changeRole: (user) => `${user.name} is now ${ROLE_LABELS[user.role].toLowerCase()}.`,
};

function runAction(api: ApiClient, user: User, action: UserAction) {
  switch (action.kind) {
    case "approve":
      return usersApi.approve(api, user.id, action.role);
    case "reject":
      return usersApi.reject(api, user.id);
    case "deactivate":
      return usersApi.deactivate(api, user.id);
    case "reactivate":
      return usersApi.reactivate(api, user.id);
    case "changeRole":
      return usersApi.changeRole(api, user.id, action.role);
  }
}

function RoleSelect({
  value,
  onChange,
  disabled,
}: {
  value: UserRole;
  onChange: (role: UserRole) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className="form-select form-select-sm"
      value={value}
      disabled={disabled}
      aria-label="Role"
      onChange={(event) => {
        const role = USER_ROLES.find((candidate) => candidate === event.target.value);
        if (role) onChange(role);
      }}
    >
      {USER_ROLES.map((role) => (
        <option key={role} value={role}>
          {ROLE_LABELS[role]}
        </option>
      ))}
    </select>
  );
}

function confirmsRole(user: User, role: UserRole): boolean {
  if (role !== "super_admin") return true;
  return window.confirm(
    `Make ${user.name} a super admin? They get full access to every project and account, and only the root super admin can take it back.`,
  );
}

function manages(viewer: User, user: User): boolean {
  if (user.isRoot || user.id === viewer.id) return false;
  return viewer.isRoot || user.role !== "super_admin";
}

function UserRow({
  user,
  viewer,
  busy,
  onAction,
}: {
  user: User;
  viewer: User;
  busy: boolean;
  onAction: (user: User, action: UserAction) => void;
}) {
  const [approveAs, setApproveAs] = useState<UserRole>("annotator");
  const manageable = manages(viewer, user);

  return (
    <tr>
      <td>
        <div className="fw-semibold">{user.name}</div>
        <div className="small muted">{user.email}</div>
      </td>
      <td>
        {ROLE_LABELS[user.role]}
        {user.isRoot ? <span className="small muted"> · root</span> : null}
      </td>
      <td>
        <span className={`status-badge status-${user.status}`}>{STATUS_LABELS[user.status]}</span>
      </td>
      <td className="small muted">{new Date(user.createdAt).toLocaleDateString()}</td>
      <td>
        {manageable ? (
          <div className="row-actions">
            {user.role !== "super_admin" &&
            (user.status === "approved" || user.status === "pending") ? (
              <AccountActions user={user} canView={user.status === "approved"} />
            ) : null}
            {user.status === "pending" || user.status === "rejected" ? (
              <>
                <RoleSelect value={approveAs} onChange={setApproveAs} disabled={busy} />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy}
                  onClick={() => {
                    if (confirmsRole(user, approveAs)) {
                      onAction(user, { kind: "approve", role: approveAs });
                    }
                  }}
                >
                  Approve
                </button>
              </>
            ) : null}
            {user.status === "pending" ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                disabled={busy}
                onClick={() => onAction(user, { kind: "reject" })}
              >
                Reject
              </button>
            ) : null}
            {user.status === "approved" ? (
              <>
                <RoleSelect
                  value={user.role}
                  disabled={busy}
                  onChange={(role) => {
                    if (confirmsRole(user, role)) onAction(user, { kind: "changeRole", role });
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  disabled={busy}
                  onClick={() => onAction(user, { kind: "deactivate" })}
                >
                  Deactivate
                </button>
              </>
            ) : null}
            {user.status === "deactivated" ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                disabled={busy}
                onClick={() => onAction(user, { kind: "reactivate" })}
              >
                Reactivate
              </button>
            ) : null}
          </div>
        ) : null}
      </td>
    </tr>
  );
}

function UsersTable({ filter, viewer }: { filter: Filter; viewer: User }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const users = useQuery({
    queryKey: ["users", filter],
    queryFn: () => usersApi.list(api, filter === "pending" ? "pending" : undefined),
  });
  const mutation = useMutation({
    mutationFn: ({ user, action }: { user: User; action: UserAction }) =>
      runAction(api, user, action),
    onSuccess: ({ user }, { action }) => {
      toast(ACTION_MESSAGES[action.kind](user), "success");
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const paging = usePagination(users.data?.users ?? []);

  if (users.isPending) return <LoadingScreen label="Loading accounts…" />;
  if (users.isError) return <div className="alert alert-danger">{errorMessage(users.error)}</div>;
  if (users.data.users.length === 0) {
    return (
      <div className="panel empty-state">
        <i className="bi bi-person-check" aria-hidden="true" />
        {filter === "pending" ? "No accounts are waiting for approval." : "No accounts yet."}
      </div>
    );
  }

  return (
    <>
      <div className="panel-table">
        <table className="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Role</th>
              <th>Status</th>
              <th>Signed up</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                viewer={viewer}
                busy={mutation.isPending && mutation.variables.user.id === user.id}
                onAction={(target, action) => mutation.mutate({ user: target, action })}
              />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination paging={paging} />
    </>
  );
}

export default function UsersAdminPage() {
  const { session } = useSession();
  const [filter, setFilter] = useState<Filter>("pending");

  if (session.status !== "signedIn" || session.user.role !== "super_admin") {
    return (
      <div className="page">
        <div className="panel empty-state">
          <i className="bi bi-question-circle" aria-hidden="true" />
          This page doesn't exist.
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Users</h2>
          <p>Approve new accounts, choose their role, and deactivate people who leave.</p>
        </div>
        <div className="filter-tabs" role="tablist">
          {(["pending", "all"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={filter === key ? "active" : undefined}
              onClick={() => setFilter(key)}
            >
              {key === "pending" ? "Awaiting approval" : "All accounts"}
            </button>
          ))}
        </div>
      </div>
      <UsersTable key={filter} filter={filter} viewer={session.user} />
    </div>
  );
}
