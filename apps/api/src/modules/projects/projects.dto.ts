import type { Member, Project } from "@bhashacheck/contracts";
import { projectSwitchesOf } from "../../lib/projectSwitches";
import { tagDefaultsOf } from "../../lib/tagDefaults";
import type { MemberRecord } from "./projects.repository";
import type { ProjectView } from "./projects.service";

export function toProjectDto(project: ProjectView): Project {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    defaultCodeMixLanguage: project.defaultCodeMixLanguage,
    ...tagDefaultsOf(project),
    ...projectSwitchesOf(project),
    access: project.access,
    taskCounts: project.taskCounts,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toMemberDto(member: MemberRecord): Member {
  return { user: member.user, roles: member.roles, addedAt: member.addedAt.toISOString() };
}
