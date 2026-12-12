"use client";

import type {
  AuthResponse,
  LoginRequest,
  PasswordResetRequest,
  User,
} from "@bhashacheck/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useMemo } from "react";
import { useApi } from "./api/context";
import { authApi } from "./api/endpoints";
import { forgetViewedUser } from "./viewing";

export type SessionState =
  { status: "loading" } | { status: "signedOut" } | { status: "signedIn"; user: User };

type SessionValue = {
  session: SessionState;
  signIn: (input: LoginRequest) => Promise<User>;
  signOut: () => Promise<void>;
  resetPassword: (input: PasswordResetRequest) => Promise<User>;
  reload: () => Promise<void>;
  setUser: (user: User) => void;
};

const SESSION_KEY = ["session"] as const;

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: async (): Promise<User | null> => {
      if (!(await api.refreshAccessToken())) return null;
      return (await authApi.me(api)).user;
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });

  const setUser = useCallback(
    (user: User | null) => queryClient.setQueryData<User | null>(SESSION_KEY, user),
    [queryClient],
  );

  const enter = useCallback(
    ({ accessToken, user }: AuthResponse) => {
      forgetViewedUser();
      api.setAccessToken(accessToken);
      queryClient.removeQueries({ predicate: (cached) => cached.queryKey[0] !== SESSION_KEY[0] });
      setUser(user);
      return user;
    },
    [api, queryClient, setUser],
  );

  const resetPassword = useCallback(
    async (input: PasswordResetRequest) => enter(await authApi.resetPassword(api, input)),
    [api, enter],
  );

  const signIn = useCallback(
    async (input: LoginRequest) => enter(await authApi.login(api, input)),
    [api, enter],
  );

  const signOut = useCallback(async () => {
    await authApi.logout(api).catch(() => undefined);
    forgetViewedUser();
    api.setAccessToken(null);
    queryClient.removeQueries({ predicate: (cached) => cached.queryKey[0] !== SESSION_KEY[0] });
    setUser(null);
  }, [api, queryClient, setUser]);

  const reload = useCallback(async () => {
    await queryClient.refetchQueries({ queryKey: SESSION_KEY });
  }, [queryClient]);

  const session: SessionState = useMemo(() => {
    if (query.isPending) return { status: "loading" };
    if (query.isError || !query.data) return { status: "signedOut" };
    return { status: "signedIn", user: query.data };
  }, [query.isPending, query.isError, query.data]);

  const value = useMemo(
    () => ({
      session,
      signIn,
      signOut,
      resetPassword,
      reload,
      setUser: (user: User) => setUser(user),
    }),
    [session, signIn, signOut, resetPassword, reload, setUser],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}
