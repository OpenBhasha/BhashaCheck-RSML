"use client";

import { DEFAULT_PREFERENCES, type Preferences } from "@bhashacheck/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "./api/context";
import { preferencesApi } from "./api/endpoints";
import { queryKeys } from "./queries";
import { viewedUserId } from "./viewing";

const SAVE_DELAY_MS = 500;

export function usePreferences(): {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
} {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const query = useQuery({
    queryKey: queryKeys.preferences(),
    queryFn: () => preferencesApi.get(api),
    staleTime: Infinity,
  });
  const { mutate: save } = useMutation({
    mutationFn: (preferences: Preferences) => preferencesApi.replace(api, preferences),
    onError: (error) => toast(errorMessage(error), "error"),
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  const update = useCallback(
    (patch: Partial<Preferences>) => {
      const current =
        queryClient.getQueryData<Preferences>(queryKeys.preferences()) ?? DEFAULT_PREFERENCES;
      const next = { ...current, ...patch };
      queryClient.setQueryData(queryKeys.preferences(), next);
      clearTimeout(timer.current);
      if (viewedUserId()) return;
      timer.current = setTimeout(() => save(next), SAVE_DELAY_MS);
    },
    [queryClient, save],
  );

  return { preferences: query.data ?? DEFAULT_PREFERENCES, update };
}
