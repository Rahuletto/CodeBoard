// Minimal session context replacing @supabase/auth-helpers-react.
// Preserves the hook API used across the app: useSupabaseClient(), useSession().
import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getBrowserSupabaseClient } from './supabase';

interface SessionContextValue {
  supabaseClient: SupabaseClient;
  session: Session | null;
  isLoading: boolean;
}

const SessionContext = createContext<SessionContextValue>({
  supabaseClient: null as unknown as SupabaseClient,
  session: null,
  isLoading: true,
});

export function SessionContextProvider({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  supabaseClient?: SupabaseClient;
  initialSession?: Session | null;
}) {
  const supabaseClient = getBrowserSupabaseClient();
  const [session, setSession] = useState<Session | null>(initialSession ?? null);
  const [isLoading, setIsLoading] = useState(!initialSession);

  useEffect(() => {
    let mounted = true;
    supabaseClient.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setIsLoading(false);
    });
    const { data: listener } = supabaseClient.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setIsLoading(false);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SessionContext.Provider value={{ supabaseClient, session, isLoading }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSupabaseClient(): SupabaseClient {
  return useContext(SessionContext).supabaseClient || getBrowserSupabaseClient();
}

export function useSession(): Session | null {
  return useContext(SessionContext).session;
}
