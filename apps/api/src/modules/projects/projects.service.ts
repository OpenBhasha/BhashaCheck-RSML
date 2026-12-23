import {
  MEMBER_ROLES,
  PROJECT_SWITCHES,
  type ProjectSwitch,
  TAG_DEFAULT_KEYS,
  type TagDefaultKey,
} from "@bhashacheck/contracts";
import { projectSwitchesOf } from "../../lib/projectSwitches";
import { tagDefaultsOf } from "../../lib/tagDefaults";
import type {
  AddMembersRequest,
  AssignableRole,
  CreateProjectRequest,
  MemberRole,
  ProjectAccess,
  UpdateMemberRequest,
  UpdateProjectRequest,
} from "@bhashacheck/contracts";
import type { Db, Executor } from "../../db/client";
import { isUniqueViolation } from "../../db/errors";
import { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import type { ObjectStorage } from "../../lib/storage";
import { type AccessService, accessForMemberRoles } from "../access/access.service";
import type { TasksService } from "../tasks/tasks.service";
import type { TaskViewersService } from "../taskViewers/taskViewers.service";
import type { TranscriptsService } from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";
import {
  deleteMember,
  deleteProject,
  findMember,
  findMemberUser,
  findProject,
  insertMember,
  insertProject,
  listAllProjects,
  listMemberCandidates,
  listMemberProjects,
  listMembers,
  type MemberRecord,
  type ProjectPatch,
  type ProjectRow,
  type ProjectWithCounts,
  updateMemberRoles,
  updateProject,
} from "./projects.repository";

export type ProjectScope = { project: ProjectRow; access: ProjectAccess };

export type ProjectView = ProjectWithCounts & { access: ProjectAccess };

export type EditorSettings = Pick<
  ProjectRow,
  "defaultCodeMixLanguage" | "tagOverrides" | TagDefaultKey | ProjectSwitch
>;

export type ProjectsService = {
  list: (user: PublicUser) => Promise<ProjectView[]>;
  get: (scope: ProjectScope, user: PublicUser) => Promise<ProjectView>;
  findAccessible: (projectId: string, user: PublicUser) => Promise<ProjectScope | null>;
  editorSettings: (projectId: string) => Promise<EditorSettings>;
  setDefaultCodeMixLanguage: (
    executor: Executor,
    projectId: string,
    language: string | null,
  ) => Promise<void>;
  create: (actor: PublicUser, input: CreateProjectRequest) => Promise<ProjectView>;
  update: (
    scope: ProjectScope,
    actor: PublicUser,
    patch: UpdateProjectRequest,
  ) => Promise<ProjectView>;
  remove: (project: ProjectRow) => Promise<void>;
  members: (projectId: string) => Promise<MemberRecord[]>;
  member: (projectId: string, userId: string) => Promise<MemberRecord | undefined>;
  memberCandidates: (
    projectId: string,
    actor: PublicUser,
    role: AssignableRole | undefined,
  ) => Promise<MemberRecord["user"][]>;
  addMembers: (
    projectId: string,
    actor: PublicUser,
    input: AddMembersRequest,
  ) => Promise<MemberRecord[]>;
  grantRoles: (
    executor: Executor,
    projectId: string,
    actor: PublicUser,
    userId: string,
    roles: readonly MemberRole[],
  ) => Promise<void>;
  updateMember: (
    projectId: string,
    actor: PublicUser,
    userId: string,
    input: UpdateMemberRequest,
  ) => Promise<{ member: MemberRecord; unassignedTasks: number }>;
  removeMember: (
    projectId: string,
    actor: PublicUser,
    userId: string,
  ) => Promise<{ unassignedTasks: number }>;
};

const ROLES_FOR_ACCOUNT: Record<AssignableRole, readonly MemberRole[]> = {
  admin: ["admin", "viewer"],
  annotator: ["annotator", "reviewer", "viewer"],
};

function assertMayManageMember(actor: PublicUser, roles: readonly MemberRole[]): void {
  if (roles.includes("admin") && actor.role !== "super_admin") {
    throw new ForbiddenError("Only the super admin can add or remove project admins");
  }
}

function assertRolesFitAccount(account: AssignableRole, roles: readonly MemberRole[]): void {
  if (!roles.every((role) => ROLES_FOR_ACCOUNT[account].includes(role))) {
    throw new RuleViolationError(
      "Admin accounts can be project admins or viewers; annotator accounts can be annotators, reviewers or viewers",
    );
  }
}

export function createProjectsService({
  db,
  access,
  tasks,
  transcripts,
  taskViewers,
  storage,
  logger,
}: {
  db: Db;
  access: AccessService;
  tasks: TasksService;
  transcripts: TranscriptsService;
  taskViewers: TaskViewersService;
  storage: ObjectStorage;
  logger: Logger;
}): ProjectsService {
  async function views(user: PublicUser, projectId?: string): Promise<ProjectView[]> {
    if (user.role === "super_admin") {
      const all = await listAllProjects(db, projectId);
      return all.map((project) => ({ ...project, access: "manage" }));
    }
    const mine = await listMemberProjects(db, user.id, projectId);
    return mine.map(({ memberRoles, ...project }) => ({
      ...project,
      access: memberRoles ? accessForMemberRoles(memberRoles) : "view",
    }));
  }

  async function view(projectId: string, user: PublicUser): Promise<ProjectView> {
    const [project] = await views(user, projectId);
    if (!project) throw new NotFoundError("Project not found");
    return project;
  }

  async function joiningAccount(
    executor: Executor,
    actor: PublicUser,
    userId: string,
    roles: readonly MemberRole[],
  ): Promise<void> {
    const user = await findMemberUser(executor, userId);
    if (!user) throw new NotFoundError("User not found");
    if (user.role === "super_admin") {
      throw new RuleViolationError("Super admins already have access to every project");
    }
    assertMayManageMember(actor, roles);
    assertRolesFitAccount(user.role, roles);
    if (user.status !== "approved") {
      throw new RuleViolationError("Only approved accounts can join a project");
    }
  }

  return {
    list: (user) => views(user),

    get: (scope, user) => view(scope.project.id, user),

    findAccessible: async (projectId, user) => {
      const project = await findProject(db, projectId);
      if (!project) return null;
      const level = await access.projectAccess(project.id, user);
      return level ? { project, access: level } : null;
    },

    editorSettings: async (projectId) => {
      const project = await findProject(db, projectId);
      if (!project) throw new NotFoundError("Project not found");
      return {
        defaultCodeMixLanguage: project.defaultCodeMixLanguage,
        tagOverrides: project.tagOverrides,
        ...tagDefaultsOf(project),
        ...projectSwitchesOf(project),
      };
    },

    setDefaultCodeMixLanguage: async (executor, projectId, language) => {
      await updateProject(executor, projectId, { defaultCodeMixLanguage: language });
    },

    create: async (actor, { name, description }) => {
      const project = await insertProject(db, { name, description, createdBy: actor.id });
      return view(project.id, actor);
    },

    update: async (scope, actor, patch) => {
      const renames = patch.name !== undefined || patch.description !== undefined;
      if (renames && actor.role !== "super_admin") {
        throw new ForbiddenError(
          "Only the super admin can rename a project or edit its description",
        );
      }
      const changes: ProjectPatch = {};
      if (patch.name !== undefined) changes.name = patch.name;
      if (patch.description !== undefined) changes.description = patch.description;
      if (patch.defaultCodeMixLanguage !== undefined) {
        changes.defaultCodeMixLanguage = patch.defaultCodeMixLanguage;
      }
      for (const key of TAG_DEFAULT_KEYS) {
        if (patch[key] !== undefined) changes[key] = patch[key];
      }
      for (const key of PROJECT_SWITCHES) {
        if (patch[key] !== undefined) changes[key] = patch[key];
      }
      await updateProject(db, scope.project.id, changes);
      return view(scope.project.id, actor);
    },

    remove: async (project) => {
      const keys = await tasks.storageKeysForProject(project.id);
      await deleteProject(db, project.id);
      await storage.remove(keys).catch((err: unknown) => {
        logger.error({ err, projectId: project.id, count: keys.length }, "failed to delete files");
      });
      await transcripts.removeForProject(project.id).catch((err: unknown) => {
        logger.error({ err, projectId: project.id }, "failed to delete transcript files");
      });
    },

    members: (projectId) => listMembers(db, projectId),

    member: (projectId, userId) => findMember(db, projectId, userId),

    memberCandidates: async (projectId, actor, role) => {
      if (role === "admin" && actor.role !== "super_admin") {
        throw new ForbiddenError("Only the super admin can add project admins");
      }
      return listMemberCandidates(db, projectId, role);
    },

    addMembers: (projectId, actor, { members }) =>
      db.transaction(async (tx) => {
        const added: MemberRecord[] = [];
        for (const { userId, roles } of members) {
          await joiningAccount(tx, actor, userId, roles);
          try {
            await insertMember(tx, { projectId, userId, roles, addedBy: actor.id });
          } catch (err) {
            if (isUniqueViolation(err, "project_members_project_id_user_id_pk")) {
              throw new ConflictError("This person is already a member of the project");
            }
            throw err;
          }
          const member = await findMember(tx, projectId, userId);
          if (!member) throw new NotFoundError("Member not found");
          added.push(member);
        }
        return added;
      }),

    grantRoles: async (executor, projectId, actor, userId, roles) => {
      const member = await findMember(executor, projectId, userId);
      if (member?.roles.includes("admin")) {
        throw new RuleViolationError("Admins of this project already see every task");
      }
      const combined = MEMBER_ROLES.filter(
        (role) => roles.includes(role) || member?.roles.includes(role),
      );
      await joiningAccount(executor, actor, userId, combined);
      if (member) {
        await updateMemberRoles(executor, projectId, userId, combined);
      } else {
        await insertMember(executor, { projectId, userId, roles: combined, addedBy: actor.id });
      }
    },

    updateMember: async (projectId, actor, userId, { roles }) => {
      const member = await findMember(db, projectId, userId);
      if (!member) throw new NotFoundError("This person isn't a member of the project");
      assertMayManageMember(actor, [...member.roles, ...roles]);
      if (member.user.role === "super_admin") {
        throw new RuleViolationError("Super admins already have access to every project");
      }
      assertRolesFitAccount(member.user.role, roles);
      const dropped = member.roles.filter((role) => !roles.includes(role));
      const unassignedTasks = await db.transaction(async (tx) => {
        const released = await tasks.releaseMember(projectId, userId, dropped, tx);
        await updateMemberRoles(tx, projectId, userId, roles);
        return released;
      });
      return { member: { ...member, roles }, unassignedTasks };
    },

    removeMember: async (projectId, actor, userId) => {
      const member = await findMember(db, projectId, userId);
      if (!member) throw new NotFoundError("This person isn't a member of the project");
      assertMayManageMember(actor, member.roles);
      if (member.user.role === "super_admin") {
        throw new RuleViolationError("Super admins already have access to every project");
      }
      return db.transaction(async (tx) => {
        const unassignedTasks = await tasks.releaseMember(projectId, userId, member.roles, tx);
        await taskViewers.removeFromProject(tx, projectId, userId);
        await deleteMember(tx, projectId, userId);
        return { unassignedTasks };
      });
    },
  };
}
