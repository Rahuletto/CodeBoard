// CORS for the Workers entrypoint. Only an allowlisted origin may receive a
// credentialed response; every other origin gets the non-credentialed default.
// Origins come from the canonical host plus the ALLOWED_ORIGINS env var
// (comma-separated scheme://host names, no paths or wildcards).
import { canonicalOrigin } from './canonical-origin';

export const CORS_METHODS = 'GET,OPTIONS,PATCH,DELETE,POST,PUT';
export const CORS_ALLOW_HEADERS =
  'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization';

function normalizeOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw === '*') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Canonical origin plus explicitly configured origins (names only). */
export function allowedOrigins(env: Record<string, unknown> = {}): string[] {
  const configured =
    (typeof env.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS) ||
    (typeof process.env.ALLOWED_ORIGINS === 'string' && process.env.ALLOWED_ORIGINS) ||
    '';
  const candidates: unknown[] = [
    typeof env.CANONICAL_ORIGIN === 'string' ? env.CANONICAL_ORIGIN : canonicalOrigin(),
    ...String(configured).split(','),
  ];
  const result: string[] = [];
  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (origin && !result.includes(origin)) result.push(origin);
  }
  return result;
}

/**
 * Headers for an API response. `request` supplies the Origin; `env` supplies
 * Worker bindings. No arbitrary Origin is ever reflected with credentials.
 */
export function corsHeadersFor(
  request: Request | null | undefined,
  env: Record<string, unknown> = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    Vary: 'Origin',
  };
  const requestOrigin = normalizeOrigin(request?.headers.get('origin'));
  if (requestOrigin && allowedOrigins(env).includes(requestOrigin)) {
    headers['Access-Control-Allow-Origin'] = requestOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  } else {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  return headers;
}
