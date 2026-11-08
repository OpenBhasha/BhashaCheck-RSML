import type { Member, Project, ProjectAccess } from "@bhashacheck/contracts";
import type { MemberRecord, ProjectWithCounts } from "./projects.repository";

export function toProjectDto(project: ProjectWithCounts, access: ProjectAccess): Project {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    defaultCodeMixLanguage: project.defaultCodeMixLanguage,
    access,
    taskCounts: project.taskCounts,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toMemberDto(member: MemberRecord): Member {
  return { user: member.user, addedAt: member.addedAt.toISOString() };
}
