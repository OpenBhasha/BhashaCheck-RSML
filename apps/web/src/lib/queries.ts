"use client";

import type { ProgressQuery } from "@bhashacheck/contracts";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "./api/context";
import { progressApi, projectsApi, tagSetsApi, tasksApi, versionsApi } from "./api/endpoints";

export const queryKeys = {
  projects: () => ["projects"] as const,
  project: (projectId: string) => ["projects", projectId] as const,
  members: (projectId: string) => ["projects", projectId, "members"] as const,
  candidates: (projectId: string, role: string) =>
    ["projects", projectId, "candidates", role] as const,
  projectTasks: (projectId: string) => ["projects", projectId, "tasks"] as const,
  tagSets: (projectId: string) => ["projects", projectId, "tag-sets"] as const,
  task: (taskId: string) => ["tasks", taskId] as const,
  versions: (taskId: string) => ["tasks", taskId, "versions"] as const,
  viewers: (taskId: string) => ["tasks", taskId, "viewers"] as const,
  viewerCandidates: (taskId: string) => ["tasks", taskId, "viewers", "candidates"] as const,
  preferences: () => ["preferences"] as const,
};

export function useProjects() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.projects(), queryFn: () => projectsApi.list(api) });
}

export function useProject(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => projectsApi.get(api, projectId),
  });
}

export function useProjectMembers(projectId: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.members(projectId),
    queryFn: () => projectsApi.members(api, projectId),
    enabled,
  });
}

export function useProjectTasks(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.projectTasks(projectId),
    queryFn: () => tasksApi.list(api, projectId),
  });
}

export function useTask(taskId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.task(taskId),
    queryFn: () => tasksApi.get(api, taskId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useTagSets(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.tagSets(projectId),
    queryFn: () => tagSetsApi.list(api, projectId),
  });
}

export function useVersions(taskId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.versions(taskId),
    queryFn: () => versionsApi.list(api, taskId),
  });
}

export function useProgress(query: ProgressQuery, projectId?: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["progress", projectId ?? "all", query],
    queryFn: () => progressApi.list(api, query, projectId),
    staleTime: 0,
  });
}
