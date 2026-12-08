// In-isolate fixed-window rate limiting. The previous implementation used
// Upstash Redis, which is no longer available after the Workers migration.
// This keeps the same per-path budgets and the same RateLimit-* response
// headers; state is per Worker isolate rather than global (documented in the
// README). It is additive and does not change route behaviour below the gate.
export type RateLimitBucket = 'save' | 'fetch' | 'regen' | 'delete' | 'default';

export const RATE_LIMITS: Record<RateLimitBucket, { limit: number; windowMs: number }> = {
  save: { limit: 20, windowMs: 60_000 },
  fetch: { limit: 40, windowMs: 60_000 },
  regen: { limit: 1, windowMs: 120_000 },
  delete: { limit: 10, windowMs: 60_000 },
  default: { limit: 60, windowMs: 60_000 },
};

type Window = { count: number; resetAt: number };
const windows = new Map<string, Window>();

// Long-lived isolates must not accumulate one permanent entry per caller.
// Sweep expired windows first; if still full, evict the oldest entries.
export const RATE_LIMIT_MAX_ENTRIES = 10_000;

export function bucketForPath(pathname: string): RateLimitBucket {
  if (pathname === '/api/save') return 'save';
  if (pathname === '/api/fetch') return 'fetch';
  if (pathname === '/api/regenerate') return 'regen';
  if (pathname === '/api/delete' || pathname === '/api/boards/delete') return 'delete';
  return 'default';
}

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
};

export function checkRateLimit(bucket: RateLimitBucket, identity: string, now = Date.now()): RateLimitResult {
  const config = RATE_LIMITS[bucket];
  const key = `${bucket}:${identity}`;
  let window = windows.get(key);
  if (!window || now >= window.resetAt) {
    if (!window && windows.size >= RATE_LIMIT_MAX_ENTRIES) evictRateLimitEntries(now);
    window = { count: 0, resetAt: now + config.windowMs };
    windows.set(key, window);
  }
  window.count += 1;
  const remaining = Math.max(config.limit - window.count, 0);
  return {
    success: window.count <= config.limit,
    limit: config.limit,
    remaining,
    resetAt: window.resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - now) / 1000)),
  };
}

/** Drop expired windows, then the oldest ones until under the cap. */
export function evictRateLimitEntries(now = Date.now()): number {
  let evicted = 0;
  for (const [key, value] of windows) {
    if (now >= value.resetAt) {
      windows.delete(key);
      evicted++;
    }
  }
  for (const [key] of windows) {
    if (windows.size < RATE_LIMIT_MAX_ENTRIES) break;
    windows.delete(key);
    evicted++;
  }
  return evicted;
}

export function trackedRateLimitEntries(): number {
  return windows.size;
}

// Exposed for tests; keeps memory bounded in long-lived isolates.
export function resetRateLimits(): void {
  windows.clear();
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'RateLimit-Limit': String(result.limit),
    'RateLimit-Remaining': String(result.remaining),
    'RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}
