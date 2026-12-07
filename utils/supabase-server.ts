// Server-side Supabase clients via @supabase/ssr cookie adapter.
// Replaces @supabase/auth-helpers-nextjs createPagesServerClient /
// createMiddlewareClient (which depend on Next.js req/res objects that do
// not exist in the Workers/vinext runtime; cookies are read from headers).
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseUrl } from './supabase';

function parseCookieHeader(header: string | undefined | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      try {
        map.set(key, decodeURIComponent(value));
      } catch {
        map.set(key, value);
      }
    }
  }
  return map;
}

function clientFromCookies(
  cookies: Map<string, string>,
  onSet?: (name: string, value: string, options?: Record<string, unknown>) => void,
  onRemove?: (name: string) => void,
): SupabaseClient {
  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      get(name: string) {
        return cookies.get(name);
      },
      set(name: string, value: string, options) {
        cookies.set(name, value);
        try {
          onSet?.(name, value, options as Record<string, unknown>);
        } catch {}
      },
      remove(name: string) {
        cookies.delete(name);
        try {
          onRemove?.(name);
        } catch {}
      },
    },
  }) as SupabaseClient;
}

// For Pages Router getServerSideProps(ctx). Never throws: with no session
// cookie the returned client's auth calls resolve to a null user/session.
export function createServerSupabaseClient(ctx: {
  req?: { headers?: Record<string, string | string[] | undefined> };
  res?: { setHeader?: (name: string, value: string | string[]) => void; getHeader?: (name: string) => unknown };
}): SupabaseClient {
  const cookieHeader = ctx?.req?.headers?.cookie;
  const cookies = parseCookieHeader(Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader);
  const pendingSetCookies: string[] = [];
  const flush = () => {
    try {
      if (ctx?.res?.setHeader && pendingSetCookies.length) {
        ctx.res.setHeader('Set-Cookie', [...pendingSetCookies]);
      }
    } catch {}
  };
  const client = clientFromCookies(
    cookies,
    (name, value) => {
      pendingSetCookies.push(`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`);
      flush();
    },
    (name) => {
      pendingSetCookies.push(`${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
      flush();
    },
  );
  return client;
}

// For web-standard route handlers (Workers fetch): reads the session from
// the request Cookie header; cookie writes are no-ops (responses are built
// separately by the handler).
export function createRouteSupabaseClient(req: Request): SupabaseClient {
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  return clientFromCookies(cookies);
}
