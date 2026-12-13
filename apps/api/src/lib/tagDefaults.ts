import type { TagDefaults } from "@bhashacheck/contracts";

export function tagDefaultsOf({
  defaultDialect,
  defaultAccent,
  defaultDomain,
}: TagDefaults): TagDefaults {
  return { defaultDialect, defaultAccent, defaultDomain };
}

export function effectiveTagDefaults(task: TagDefaults, project: TagDefaults): TagDefaults {
  return {
    defaultDialect: task.defaultDialect ?? project.defaultDialect,
    defaultAccent: task.defaultAccent ?? project.defaultAccent,
    defaultDomain: task.defaultDomain ?? project.defaultDomain,
  };
}
