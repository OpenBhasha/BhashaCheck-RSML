import type {
  AssignableRole,
  CreateProjectRequest,
  ProjectAccess,
  UpdateProjectRequest,
} from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import { isUniqueViolation } from "../../db/errors";
import { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import type { ObjectStorage } from "../../lib/storage";
import type { AccessService } from "../access/access.service";
import type { TasksService } from "../tasks/tasks.service";
import type { PublicUser } from "../users/users.repository";
import {
  deleteMember,
  deleteProject,
  findMember,
  findMemberUser,
  findProject,
  insertMember,
  insertProject,
  listMemberCandidates,
  listMembers,
  listProjectsWithCounts,
  type MemberRecord,
  type ProjectListScope,
  type ProjectPatch,
  type ProjectRow,
  type ProjectWithCounts,
  updateProject,
} from "./projects.repository";

export type ProjectScope = { project: ProjectRow; access: ProjectAccess };

export type ProjectsService = {
  list: (user: PublicUser) => Promise<ProjectWithCounts[]>;
  get: (scope: ProjectScope, user: PublicUser) => Promise<ProjectWithCounts>;
  findAccessible: (projectId: string, user: PublicUser) => Promise<ProjectScope | null>;
  create: (actor: PublicUser, input: CreateProjectRequest) => Promise<ProjectWithCounts>;
  update: (
    scope: ProjectScope,
    actor: PublicUser,
    patch: UpdateProjectRequest,
  ) => Promise<ProjectWithCounts>;
  remove: (project: ProjectRow) => Promise<void>;
  members: (projectId: string) => Promise<MemberRecord[]>;
  memberCandidates: (
    projectId: string,
    actor: PublicUser,
    role: AssignableRole,
  ) => Promise<MemberRecord["user"][]>;
  addMember: (projectId: string, actor: PublicUser, userId: string) => Promise<MemberRecord>;
  removeMember: (
    projectId: string,
    actor: PublicUser,
    userId: string,
  ) => Promise<{ unassignedTasks: number }>;
};

function listScope(user: PublicUser): ProjectListScope {
  if (user.role === "super_admin") return { kind: "all" };
  return { kind: "member", userId: user.id, onlyOwnTasks: user.role === "annotator" };
}

function assertMayManageMember(actor: PublicUser, member: MemberRecord["user"]): void {
  if (member.role === "admin" && actor.role !== "super_admin") {
    throw new ForbiddenError("Only the super admin can add or remove project admins");
  }
}

export function createProjectsService({
  db,
  access,
  tasks,
  storage,
  logger,
}: {
  db: Db;
  access: AccessService;
  tasks: TasksService;
  storage: ObjectStorage;
  logger: Logger;
}): ProjectsService {
  async function withCounts(projectId: string, user: PublicUser): Promise<ProjectWithCounts> {
    const [project] = await listProjectsWithCounts(db, listScope(user), projectId);
    if (!project) throw new NotFoundError("Project not found");
    return project;
  }

  return {
    list: (user) => listProjectsWithCounts(db, listScope(user)),

    get: (scope, user) => withCounts(scope.project.id, user),

    findAccessible: async (projectId, user) => {
      const project = await findProject(db, projectId);
      if (!project) return null;
      const level = await access.projectAccess(project.id, user);
      return level ? { project, access: level } : null;
    },

    create: async (actor, { name, description }) => {
      const project = await insertProject(db, { name, description, createdBy: actor.id });
      return withCounts(project.id, actor);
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
      await updateProject(db, scope.project.id, changes);
      return withCounts(scope.project.id, actor);
    },

    remove: async (project) => {
      const keys = await tasks.storageKeysForProject(project.id);
      await deleteProject(db, project.id);
      await storage.remove(keys).catch((err: unknown) => {
        logger.error({ err, projectId: project.id, count: keys.length }, "failed to delete audio");
      });
    },

    members: (projectId) => listMembers(db, projectId),

    memberCandidates: async (projectId, actor, role) => {
      if (role === "admin" && actor.role !== "super_admin") {
        throw new ForbiddenError("Only the super admin can add project admins");
      }
      return listMemberCandidates(db, projectId, role);
    },

    addMember: async (projectId, actor, userId) => {
      const user = await findMemberUser(db, userId);
      if (!user) throw new NotFoundError("User not found");
      if (user.role === "super_admin") {
        throw new RuleViolationError("Super admins already have access to every project");
      }
      assertMayManageMember(actor, user);
      if (user.status !== "approved") {
        throw new RuleViolationError("Only approved accounts can join a project");
      }
      try {
        await insertMember(db, { projectId, userId, addedBy: actor.id });
      } catch (err) {
        if (isUniqueViolation(err, "project_members_project_id_user_id_pk")) {
          throw new ConflictError("This person is already a member of the project");
        }
        throw err;
      }
      const member = await findMember(db, projectId, userId);
      if (!member) throw new NotFoundError("Member not found");
      return member;
    },

    removeMember: async (projectId, actor, userId) => {
      const member = await findMember(db, projectId, userId);
      if (!member) throw new NotFoundError("This person isn't a member of the project");
      assertMayManageMember(actor, member.user);
      return db.transaction(async (tx) => {
        const unassignedTasks = await tasks.unassignUnfinished(projectId, userId, tx);
        await deleteMember(tx, projectId, userId);
        return { unassignedTasks };
      });
    },
  };
}
