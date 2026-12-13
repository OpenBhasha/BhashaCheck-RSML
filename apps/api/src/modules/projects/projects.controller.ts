import {
  addMembersRequestSchema,
  createProjectRequestSchema,
  memberCandidatesQuerySchema,
  type MemberCandidatesResponse,
  memberParamsSchema,
  type MembersResponse,
  type ProjectResponse,
  type ProjectsResponse,
  type RemoveMemberResponse,
  updateMemberRequestSchema,
  type UpdateMemberResponse,
  updateProjectRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { projectScope } from "../../http/middleware/scope";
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
  | "addMembers"
  | "updateMember"
  | "removeMember",
  RequestHandler
>;

export function createProjectsController(projects: ProjectsService): ProjectsController {
  return {
    list: async (req, res) => {
      const user = authUser(req);
      const body: ProjectsResponse = {
        projects: (await projects.list(user)).map(toProjectDto),
      };
      res.json(body);
    },

    create: async (req, res) => {
      const user = authUser(req);
      const project = await projects.create(user, createProjectRequestSchema.parse(req.body));
      const body: ProjectResponse = { project: toProjectDto(project) };
      res.status(201).json(body);
    },

    get: async (req, res) => {
      const scope = projectScope(req);
      const project = await projects.get(scope, authUser(req));
      const body: ProjectResponse = { project: toProjectDto(project) };
      res.json(body);
    },

    update: async (req, res) => {
      const scope = projectScope(req);
      const patch = updateProjectRequestSchema.parse(req.body);
      const project = await projects.update(scope, authUser(req), patch);
      const body: ProjectResponse = { project: toProjectDto(project) };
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

    addMembers: async (req, res) => {
      const input = addMembersRequestSchema.parse(req.body);
      const members = await projects.addMembers(projectScope(req).project.id, authUser(req), input);
      const body: MembersResponse = { members: members.map(toMemberDto) };
      res.status(201).json(body);
    },

    updateMember: async (req, res) => {
      const { userId } = memberParamsSchema.parse(req.params);
      const result = await projects.updateMember(
        projectScope(req).project.id,
        authUser(req),
        userId,
        updateMemberRequestSchema.parse(req.body),
      );
      const body: UpdateMemberResponse = {
        member: toMemberDto(result.member),
        unassignedTasks: result.unassignedTasks,
      };
      res.json(body);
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
