import type { ProjectSwitches } from "@bhashacheck/contracts";

export function projectSwitchesOf({
  rsmlEnabled,
  annotatorFilters,
  annotatorSorting,
  navigationButtons,
}: ProjectSwitches): ProjectSwitches {
  return { rsmlEnabled, annotatorFilters, annotatorSorting, navigationButtons };
}
