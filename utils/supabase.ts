// Browser Supabase client (singleton) via @supabase/ssr.
// Replaces @supabase/auth-helpers-nextjs createPagesBrowserClient.
import { createBrowserClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function supabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
}

export function supabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
}

let browserClient: SupabaseClient | null = null;

export function getBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) return browserClient;
  if (typeof window !== 'undefined') {
    browserClient = createBrowserClient(supabaseUrl(), supabaseAnonKey()) as SupabaseClient;
  } else {
    // SSR pass of a client component: no session persistence needed server-side.
    browserClient = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return browserClient;
}
