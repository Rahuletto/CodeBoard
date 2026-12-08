// Server-side better-auth identity helpers.
//
// SECURITY: identity comes only from a server-verified session (better-auth
// backed by D1), never from client-supplied fields.
import { getAuth } from './auth';
import { identitySubjects, identityOwnsBoard } from './ownership';

export type VerifiedIdentity = {
  /** Authoritative authorization subject: the better-auth user id. */
  pid: string;
  userId: string;
  email?: string;
  name?: string;
  avatarUrl?: string;
};

export function identityFromVerifiedUser(user: any): VerifiedIdentity {
  return {
    pid: String(user?.id ?? ''),
    userId: String(user?.id ?? ''),
    email: typeof user?.email === 'string' ? user.email : undefined,
    name: typeof user?.name === 'string' ? user.name : undefined,
    avatarUrl: typeof user?.image === 'string' ? user.image : undefined,
  };
}

export { identitySubjects, identityOwnsBoard };

/**
 * Verified identity for server code. Returns null on any error/missing session.
 */

/**
 * Build a web-standard `Headers` from a Pages Router / Node `IncomingMessage`.
 * Node headers may be `string | string[] | undefined`; arrays are joined with
 * ", " (RFC 7230). Used by SSR `getServerSideProps` to feed better-auth.
 */
export function headersFromNodeRequest(req: { headers?: Record<string, string | string[] | undefined> } | null | undefined): Headers {
  const headers = new Headers();
  const raw = (req && req.headers) || {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (typeof value === 'string') headers.set(key, value);
  }
  return headers;
}
export async function getVerifiedUser(req: Request): Promise<VerifiedIdentity | null> {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: req.headers });
    const user = (session as any)?.user ?? null;
    if (!user) return null;
    return identityFromVerifiedUser(user);
  } catch {
    return null;
  }
}


/**
 * Verified identity from a Headers instance (Pages Router SSR). better-auth
 * needs a Headers object, not a raw Node IncomingHttpHeaders map.
 */
export async function getVerifiedUserFromHeaders(headers: Headers): Promise<VerifiedIdentity | null> {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers });
    const user = (session as any)?.user ?? null;
    if (!user) return null;
    return identityFromVerifiedUser(user);
  } catch {
    return null;
  }
}

// better-auth sets cookies directly on its Response; these are kept as no-ops
// for call-site compatibility with existing routes/entrypoint.
export function finalizeRouteResponse(_req: Request, response: Response): Response {
  return response;
}

export const flushAuthHeaders = finalizeRouteResponse;
