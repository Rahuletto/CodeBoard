// Restores the pre-migration /api/* gate and per-path rate limits at the
// Worker edge. Public endpoints stay public; everything else requires either
// the legacy Authorization API key header or a verified better-auth session
// cookie (the new board APIs are called from the browser without a header).
import { getVerifiedUser } from './auth-server';
import { bucketForPath, checkRateLimit, rateLimitHeaders, type RateLimitBucket } from './rate-limit';
import { jsonResponse } from './api-responses';

export const PUBLIC_API_PATHS = new Set(['/api', '/api/ping', '/api/teapot', '/api/og', '/api/auth']);

export function isPublicApiPath(pathname: string): boolean {
  return (
    PUBLIC_API_PATHS.has(pathname) ||
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/')
  );
}

// Legacy header name kept only so inbound requests can have it *removed*.
// It is never used to decide whether a request was guarded: a caller can set
// any header it likes. The "already guarded" state travels out-of-band on an
// internally reconstructed Request (symbol + WeakSet), so a forged header
// cannot reach the downstream API.
export const GUARD_HEADER = 'x-codeboard-api-guarded';
const INTERNAL_GUARDED = Symbol('codeboard.internal.guarded');
const internallyGuarded = new WeakSet<object>();

/**
 * Rebuild a Request with modified headers. Constructing from a Request first
 * argument does not reliably apply a new Headers object in every runtime, so
 * pass an explicit URL/method and forward the (unread) body as a stream.
 */
function rebuildRequest(req: Request, change: (headers: Headers) => void): Request {
  const headers = new Headers(req.headers);
  change(headers);
  const init: RequestInit & { duplex?: string } = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = req.clone().body;
    init.duplex = 'half';
  }
  return new Request(req.url, init);
}

/** Remove any client-supplied guard marker before the gate is evaluated. */
export function stripClientGuardHeader(req: Request): Request {
  if (!req.headers.has(GUARD_HEADER)) return req;
  return rebuildRequest(req, (headers) => headers.delete(GUARD_HEADER));
}

/** Mark a request that this process has actually passed through the gate. */
export function markInternallyGuarded(req: Request): Request {
  // Also strip the marker defensively: no client header may travel onward.
  const guarded = rebuildRequest(req, (headers) => headers.delete(GUARD_HEADER));
  Object.defineProperty(guarded, INTERNAL_GUARDED, {
    value: true,
    enumerable: false,
    configurable: false,
  });
  internallyGuarded.add(guarded);
  return guarded;
}

/** True only for a Request object created by markInternallyGuarded(). */
export function isInternallyGuarded(req: Request): boolean {
  return internallyGuarded.has(req) || (req as any)[INTERNAL_GUARDED] === true;
}

export type ApiGuardResult = {
  blocked: Response | null;
  headers: Record<string, string>;
};

function clientIdentity(req: Request): string {
  // Cloudflare overwrites cf-connecting-ip at the edge; x-forwarded-for is
  // caller-controlled and must not be able to mint unlimited rate buckets.
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-real-ip') ||
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown'
  );
}

export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function rateLimited(bucket: RateLimitBucket, identity: string): ApiGuardResult {
  const result = checkRateLimit(bucket, identity);
  const headers = {
    ...rateLimitHeaders(result),
    'Retry-After': String(result.retryAfterSeconds),
  };
  if (result.success) return { blocked: null, headers };
  return {
    blocked: jsonResponse(
      {
        message: 'Ratelimited !',
        warning: 'Repeating this periodically may result of invokation of your API access.',
        status: 429,
      },
      429,
      headers,
    ),
    headers,
  };
}

/**
 * Returns a blocking Response (401/429) or null. The returned headers must be
 * copied onto the real downstream Response for successful requests.
 */
export async function guardApiRequest(req: Request): Promise<ApiGuardResult> {
  // Defence in depth: a request this process already gated is not gated twice.
  // This cannot be triggered by a header — only markInternallyGuarded() sets it.
  if (isInternallyGuarded(req)) return { blocked: null, headers: {} };
  let pathname = '';
  try {
    pathname = new URL(req.url).pathname;
  } catch {
    return { blocked: null, headers: {} };
  }
  if (!isApiPath(pathname)) return { blocked: null, headers: {} };

  const authorization = req.headers.get('authorization');
  const identity = authorization || clientIdentity(req);

  if (isPublicApiPath(pathname)) {
    // Old middleware applied the default bucket to these public endpoints.
    return rateLimited('default', identity);
  }

  if (!authorization) {
    // No header: the browser board APIs rely on a verified better-auth cookie.
    // Absent a cookie there is nothing to validate, so fail closed without a
    // network call to better-auth.
    if (!req.headers.get('cookie')) {
      return {
        blocked: jsonResponse(
          { message: 'Not Authorized !!', from: 'MIDDLEWARE', status: 401 },
          401,
        ),
        headers: {},
      };
    }
    const verified = await getVerifiedUser(req);
    if (!verified) {
      return {
        blocked: jsonResponse(
          { message: 'Not Authorized !!', from: 'MIDDLEWARE', status: 401 },
          401,
        ),
        headers: {},
      };
    }
  }

  return rateLimited(bucketForPath(pathname), identity);
}
