// Server-side Supabase clients via @supabase/ssr cookie adapter.
// Replaces @supabase/auth-helpers-nextjs createPagesServerClient /
// createMiddlewareClient (which depend on Next.js req/res objects that do
// not exist in the Workers/vinext runtime; cookies are read from headers).
//
// SECURITY: server code must never trust `supabase.auth.getSession()` — it
// only decodes the cookie. Every identity decision in this app goes through
// `supabase.auth.getUser()`, which validates the access token with Supabase
// Auth. `getVerifiedUser()` below is the single verified-identity helper.
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseUrl } from './supabase';

type CookieOptions = {
  maxAge?: number;
  expires?: Date | string | number;
  path?: string;
  domain?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: string;
  priority?: string;
  partitioned?: boolean;
};

type PendingCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
  removed?: boolean;
};

type RouteCookieContext = {
  cookies: PendingCookie[];
  flushed: boolean;
};

// A request-scoped store for cookies written by @supabase/ssr while a route
// handler runs. The Worker entrypoint (or the route itself via
// finalizeRouteResponse) writes these onto the real Response.
const routeContexts = new WeakMap<Request, RouteCookieContext>();

const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
  Expires: '0',
  Pragma: 'no-cache',
};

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

function upsertCookie(list: PendingCookie[], cookie: PendingCookie): void {
  const idx = list.findIndex((c) => c.name === cookie.name);
  if (idx >= 0) list[idx] = cookie;
  else list.push(cookie);
}

// Serialize one Supabase cookie using the options supplied by @supabase/ssr
// (expiry, Max-Age, Path, Secure, Domain, SameSite) instead of hardcoding a
// partial set of flags.
export function serializeAuthCookie(cookie: PendingCookie): string {
  const options = cookie.options ?? {};
  const parts = [
    `${cookie.name}=${encodeURIComponent(cookie.value)}`,
    `Path=${options.path ?? '/'}`,
  ];
  const maxAge = cookie.removed
    ? 0
    : typeof options.maxAge === 'number'
      ? Math.floor(options.maxAge)
      : undefined;
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  const expires = cookie.removed ? new Date(0) : options.expires;
  if (expires !== undefined && expires !== null) {
    const date = expires instanceof Date ? expires : new Date(expires);
    if (!Number.isNaN(date.getTime())) parts.push(`Expires=${date.toUTCString()}`);
  }
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.secure || cookie.removed) parts.push('Secure');
  parts.push('HttpOnly');
  if (options.sameSite) {
    const raw = String(options.sameSite).toLowerCase();
    parts.push(
      `SameSite=${raw.charAt(0).toUpperCase()}${raw.slice(1)}`,
    );
  } else {
    parts.push('SameSite=Lax');
  }
  if (options.priority) parts.push(`Priority=${options.priority}`);
  if (options.partitioned) parts.push('Partitioned');
  return parts.join('; ');
}

function cookieName(cookie: string): string {
  return cookie.split('=', 1)[0].trim();
}

/**
 * Merge auth cookies into a Response, replacing any existing Set-Cookie with
 * the same name so refreshes never accumulate stale duplicates. Refreshes are
 * also marked non-cacheable as required for Supabase token rotation.
 */
export function applyAuthCookies(response: Response, cookies: PendingCookie[]): Response {
  if (!cookies.length) return response;
  const headers = new Headers(response.headers);
  const byName = new Map<string, string>();
  const existing = typeof headers.getSetCookie === 'function'
    ? headers.getSetCookie()
    : (headers.get('set-cookie') ?? '').split(',').filter(Boolean);
  for (const value of existing) byName.set(cookieName(value), value.trim());
  for (const cookie of cookies) byName.set(cookie.name, serializeAuthCookie(cookie));
  headers.delete('Set-Cookie');
  for (const value of byName.values()) headers.append('Set-Cookie', value);
  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function contextFor(req: Request): RouteCookieContext {
  let ctx = routeContexts.get(req);
  if (!ctx) {
    ctx = { cookies: [], flushed: false };
    routeContexts.set(req, ctx);
  }
  return ctx;
}

function clientFromCookies(
  cookies: Map<string, string>,
  onSet?: (name: string, value: string, options?: CookieOptions) => void,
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
          onSet?.(name, value, options as CookieOptions | undefined);
        } catch {}
      },
      remove(name: string, options) {
        cookies.delete(name);
        try {
          onRemove?.(name);
          // Some @supabase/ssr versions call remove(name, options); record the
          // options so expiry flags survive a sign-out on the wire too.
          if (options) onSet?.(name, '', { ...(options as CookieOptions), maxAge: 0 });
        } catch {}
      },
    },
  }) as SupabaseClient;
}

// For Pages Router getServerSideProps(ctx). Cookie writes are de-duplicated
// by name and the full option set from @supabase/ssr is preserved.
export function createServerSupabaseClient(ctx: {
  req?: { headers?: Record<string, string | string[] | undefined> };
  res?: { setHeader?: (name: string, value: string | string[]) => void; getHeader?: (name: string) => unknown };
}): SupabaseClient {
  const cookieHeader = ctx?.req?.headers?.cookie;
  const cookies = parseCookieHeader(Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader);
  const pending: PendingCookie[] = [];
  const flush = () => {
    try {
      if (ctx?.res?.setHeader && pending.length) {
        ctx.res.setHeader('Set-Cookie', pending.map(serializeAuthCookie));
        ctx.res.setHeader('Cache-Control', NO_STORE_HEADERS['Cache-Control']);
        ctx.res.setHeader('Expires', NO_STORE_HEADERS.Expires);
        ctx.res.setHeader('Pragma', NO_STORE_HEADERS.Pragma);
      }
    } catch {}
  };
  return clientFromCookies(
    cookies,
    (name, value, options) => {
      upsertCookie(pending, { name, value, options });
      flush();
    },
    (name) => {
      upsertCookie(pending, { name, value: '', options: { maxAge: 0, expires: new Date(0) }, removed: true });
      flush();
    },
  );
}

// For web-standard route handlers (Workers fetch): reads the session from
// the request Cookie header. Supabase refreshes are recorded in a
// request-scoped context and written to the Response by finalizeRouteResponse
// (also called by the Worker entrypoint as a safety net).
export function createRouteSupabaseClient(req: Request): SupabaseClient {
  const ctx = contextFor(req);
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  return clientFromCookies(
    cookies,
    (name, value, options) => upsertCookie(ctx.cookies, { name, value, options }),
    (name) => upsertCookie(ctx.cookies, { name, value: '', options: { maxAge: 0, expires: new Date(0) }, removed: true }),
  );
}

/** Write any Supabase cookie refresh onto the real Response (once). */
export function finalizeRouteResponse(req: Request, response: Response): Response {
  const ctx = routeContexts.get(req);
  if (!ctx || ctx.flushed || !ctx.cookies.length) return response;
  ctx.flushed = true;
  return applyAuthCookies(response, ctx.cookies);
}

// Alias used by the Worker entrypoint.
export const flushAuthHeaders = finalizeRouteResponse;

export type VerifiedIdentity = {
  /** Authoritative authorization subject: the immutable Supabase auth UUID. */
  pid: string;
  userId: string;
  /**
   * Provider ids attested by Supabase Auth in `user.identities`. Used only to
   * recognise legacy boards/rows whose author id was a provider id; never
   * sourced from the user-editable `user_metadata`.
   */
  providerIds: string[];
  email?: string;
  name?: string;
  avatarUrl?: string;
};

/** Build the verified subject list from a getUser()-validated Supabase user. */
export function identityFromVerifiedUser(user: User): VerifiedIdentity {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const providerIds: string[] = [];
  const identities = (user as any).identities;
  if (Array.isArray(identities)) {
    for (const identity of identities) {
      // Supabase-managed identity fields, not user_metadata.
      const candidates: unknown[] = [
        identity?.id,
        identity?.identityData?.provider_id,
        identity?.identity_data?.provider_id,
      ];
      for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate && !providerIds.includes(candidate)) {
          providerIds.push(candidate);
        }
      }
    }
  }
  return {
    pid: user.id,
    userId: user.id,
    providerIds,
    email: user.email,
    // Display-only metadata: never used for ownership or key disclosure.
    name: typeof metadata.name === 'string' ? metadata.name : undefined,
    avatarUrl: typeof metadata.avatar_url === 'string' ? metadata.avatar_url : undefined,
  };
}

/** Every subject this verified caller legitimately owns. */
export function identitySubjects(
  identity: Pick<VerifiedIdentity, 'pid' | 'userId' | 'providerIds'>,
): string[] {
  const subjects = [identity.pid, identity.userId, ...(identity.providerIds || [])];
  return [...new Set(subjects.filter((s): s is string => typeof s === 'string' && s.length > 0))];
}

/** Ownership check shared by every board mutation and listing path. */
export function identityOwnsBoard(
  board: { author?: unknown; madeBy?: unknown } | null,
  identity: Pick<VerifiedIdentity, 'pid' | 'userId' | 'providerIds'>,
): boolean {
  if (!board) return false;
  const subjects = new Set(identitySubjects(identity));
  return (
    (typeof board.author === 'string' && subjects.has(board.author)) ||
    (typeof board.madeBy === 'string' && subjects.has(board.madeBy))
  );
}

/**
 * Verified identity for server code. Uses getUser() (network validation),
 * never getSession() (unverified cookie decode). Returns null on any error.
 */
export async function getVerifiedUser(req: Request): Promise<VerifiedIdentity | null> {
  const supabase = createRouteSupabaseClient(req);
  let user: User | null = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user ?? null;
  } catch {
    return null;
  }
  if (!user) return null;
  return identityFromVerifiedUser(user);
}
