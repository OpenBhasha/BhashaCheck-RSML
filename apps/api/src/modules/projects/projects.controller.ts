import {
  addMemberRequestSchema,
  createProjectRequestSchema,
  memberCandidatesQuerySchema,
  type MemberCandidatesResponse,
  memberParamsSchema,
  type MemberResponse,
  type MembersResponse,
  type ProjectResponse,
  type ProjectsResponse,
  type RemoveMemberResponse,
  updateProjectRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { projectScope } from "../../http/middleware/scope";
import { accessForRole } from "../access/access.service";
import { toMemberDto, toProjectDto } from "./projects.dto";
import type { ProjectsService } from "./projects.service";

export type ProjectsController = Record<
  | "list"
  | "create"
  | "get"
  | "update"
  | "remove"
  | "members"
  | "candidates"
  | "addMember"
  | "removeMember",
  RequestHandler
>;

export function createProjectsController(projects: ProjectsService): ProjectsController {
  return {
    list: async (req, res) => {
      const user = authUser(req);
      const body: ProjectsResponse = {
        projects: (await projects.list(user)).map((project) =>
          toProjectDto(project, accessForRole(user)),
        ),
      };
      res.json(body);
    },

    create: async (req, res) => {
      const user = authUser(req);
      const project = await projects.create(user, createProjectRequestSchema.parse(req.body));
      const body: ProjectResponse = { project: toProjectDto(project, "manage") };
      res.status(201).json(body);
    },

    get: async (req, res) => {
      const scope = projectScope(req);
      const project = await projects.get(scope, authUser(req));
      const body: ProjectResponse = { project: toProjectDto(project, scope.access) };
      res.json(body);
    },

    update: async (req, res) => {
      const scope = projectScope(req);
      const patch = updateProjectRequestSchema.parse(req.body);
      const project = await projects.update(scope, authUser(req), patch);
      const body: ProjectResponse = { project: toProjectDto(project, scope.access) };
      res.json(body);
    },

    remove: async (req, res) => {
      await projects.remove(projectScope(req).project);
      res.status(204).end();
    },

    members: async (req, res) => {
      const members = await projects.members(projectScope(req).project.id);
      const body: MembersResponse = { members: members.map(toMemberDto) };
      res.json(body);
    },

    candidates: async (req, res) => {
      const { role } = memberCandidatesQuerySchema.parse(req.query);
      const users = await projects.memberCandidates(
        projectScope(req).project.id,
        authUser(req),
        role,
      );
      const body: MemberCandidatesResponse = { users };
      res.json(body);
    },

    addMember: async (req, res) => {
      const { userId } = addMemberRequestSchema.parse(req.body);
      const member = await projects.addMember(projectScope(req).project.id, authUser(req), userId);
      const body: MemberResponse = { member: toMemberDto(member) };
      res.status(201).json(body);
    },

    removeMember: async (req, res) => {
      const { userId } = memberParamsSchema.parse(req.params);
      const result = await projects.removeMember(
        projectScope(req).project.id,
        authUser(req),
        userId,
      );
      const body: RemoveMemberResponse = result;
      res.json(body);
    },
  };
}
