import type { ProjectSwitches } from "@bhashacheck/contracts";

export function projectSwitchesOf({
  rsmlEnabled,
  annotatorFilters,
  annotatorSorting,
  annotatorTaskNav,
}: ProjectSwitches): ProjectSwitches {
  return { rsmlEnabled, annotatorFilters, annotatorSorting, annotatorTaskNav };
}
