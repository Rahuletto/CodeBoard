// Restores the pre-migration /api/* gate and per-path rate limits at the
// Worker edge. Public endpoints stay public; everything else requires either
// the legacy Authorization API key header or a verified Supabase session
// cookie (the new board APIs are called from the browser without a header).
import { getVerifiedUser } from './supabase-server';
import { bucketForPath, checkRateLimit, rateLimitHeaders, type RateLimitBucket } from './rate-limit';
import { jsonResponse } from './api-responses';

export const PUBLIC_API_PATHS = new Set(['/api', '/api/ping', '/api/teapot', '/api/og']);
export const GUARD_HEADER = 'x-codeboard-api-guarded';

export type ApiGuardResult = {
  blocked: Response | null;
  headers: Record<string, string>;
};

function clientIdentity(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-real-ip') ||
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
  let pathname = '';
  try {
    pathname = new URL(req.url).pathname;
  } catch {
    return { blocked: null, headers: {} };
  }
  if (!isApiPath(pathname)) return { blocked: null, headers: {} };

  const authorization = req.headers.get('authorization');
  const identity = authorization || clientIdentity(req);

  if (PUBLIC_API_PATHS.has(pathname)) {
    // Old middleware applied the default bucket to these public endpoints.
    return rateLimited('default', identity);
  }

  if (!authorization) {
    // No header: the browser board APIs rely on a verified Supabase cookie.
    // Absent a cookie there is nothing to validate, so fail closed without a
    // network call to Supabase Auth.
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
