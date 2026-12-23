import type { ProjectAccess, ProjectSwitches } from "@bhashacheck/contracts";

export type ViewerRules = { filters: boolean; sorting: boolean; taskNav: boolean };

export function viewerRules(
  project: ProjectSwitches & { access: ProjectAccess },
  { reviewing = false }: { reviewing?: boolean } = {},
): ViewerRules {
  const limited = project.access === "annotate" && !reviewing;
  return {
    filters: !limited || project.annotatorFilters,
    sorting: !limited || project.annotatorSorting,
    taskNav: !limited || project.annotatorTaskNav,
  };
}
