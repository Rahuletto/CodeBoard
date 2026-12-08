// Better-auth session context. Preserves the hook API used across the app:
// useSession(), useAuthClient() (returns the better-auth client).
import React, { createContext, useContext, useMemo } from 'react';
import { authClient } from './auth-client';

type SessionContextValue = {
  authClient: typeof authClient;
  session: any;
  isLoading: boolean;
};

const SessionContext = createContext<SessionContextValue>({
  authClient,
  session: null,
  isLoading: true,
});

export function SessionContextProvider({ children }: { children: React.ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const value = useMemo<SessionContextValue>(
    () => ({ authClient, session: (data ?? null) as any, isLoading: isPending }),
    [data, isPending],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext).session;
}

export function useAuthClient() {
  return useContext(SessionContext).authClient;
}
