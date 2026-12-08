// Targeted regression tests for the PR #96 security blockers.
// Run with: bun test tests/security-routes.test.ts
//
// These tests never touch a real Supabase project or Durable Object: identity
// and store are mocked, and all key-like strings below are inert fixtures.
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Capture real helpers BEFORE any mock.module() call so cookie behaviour is
// tested against the implementation, not the route-level identity stub.
const realAuth = await import('../utils/supabase-server');
const { serializeAuthCookie, applyAuthCookies, finalizeRouteResponse } = realAuth;
const { canonicalOrigin } = await import('../utils/canonical-origin');
const rateLimit = await import('../utils/rate-limit');

const json = async (res: Response) => (await res.json()) as any;
const url = (path: string) => `https://codeboard.tech${path}`;
const deleteReq = () => new Request(url('/api/boards/delete?key=x'), {
  headers: { authorization: 'fixture-api-key' },
});
const pingReq = () => new Request(url('/api/ping'));

describe('Supabase auth cookie propagation (MAJOR-3)', () => {
  it('serializes every option Supabase supplies, once', () => {
    const cookie = serializeAuthCookie({
      name: 'sb-access-token',
      value: 'fixture-token',
      options: {
        maxAge: 3600,
        expires: new Date('2030-01-01T00:00:00Z'),
        path: '/',
        secure: true,
        sameSite: 'lax',
        priority: 'high',
      },
    });
    expect(cookie).toContain('sb-access-token=fixture-token');
    expect(cookie).toContain('Max-Age=3600');
    expect(cookie).toContain('Expires=Tue, 01 Jan 2030 00:00:00 GMT');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Priority=high');
    expect(cookie.match(/sb-access-token=/g)).toHaveLength(1);
  });

  it('replaces same-name Set-Cookie and marks the response non-cacheable', () => {
    const response = new Response('{}', {
      headers: {
        'set-cookie': 'sb-access-token=stale; Path=/',
        'content-type': 'application/json',
      },
    });
    response.headers.append('Set-Cookie', 'unrelated=keep; Path=/');
    const merged = applyAuthCookies(response, [
      { name: 'sb-access-token', value: 'fresh' },
    ]);
    const cookies = merged.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies.some((c) => c.startsWith('sb-access-token=fresh'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('unrelated=keep'))).toBe(true);
    expect(cookies.some((c) => c.includes('sb-access-token=stale'))).toBe(false);
    expect(merged.headers.get('Cache-Control')).toContain('no-store');
    expect(merged.headers.get('Expires')).toBe('0');
    expect(merged.headers.get('Pragma')).toBe('no-cache');
  });

  it('finalizeRouteResponse is a safe pass-through with no pending refresh', () => {
    const req = new Request(url('/api/ping'));
    const original = new Response('ok');
    expect(finalizeRouteResponse(req, original)).toBe(original);
  });
});

describe('canonical origin (MINOR-3)', () => {
  it('defaults to the canonical production host', () => {
    const savedOrigin = process.env.CANONICAL_ORIGIN;
    const savedPublic = process.env.NEXT_PUBLIC_CANONICAL_ORIGIN;
    try {
      delete process.env.CANONICAL_ORIGIN;
      delete process.env.NEXT_PUBLIC_CANONICAL_ORIGIN;
      expect(canonicalOrigin()).toBe('https://codeboard.tech');
    } finally {
      if (savedOrigin === undefined) delete process.env.CANONICAL_ORIGIN;
      else process.env.CANONICAL_ORIGIN = savedOrigin;
      if (savedPublic === undefined) delete process.env.NEXT_PUBLIC_CANONICAL_ORIGIN;
      else process.env.NEXT_PUBLIC_CANONICAL_ORIGIN = savedPublic;
    }
  });

  it('ignores workers.dev and localhost request hosts', () => {
    expect(canonicalOrigin('https://codeboard.marban.workers.dev/bin/abc')).toBe(
      'https://codeboard.tech',
    );
    expect(canonicalOrigin('http://localhost:3000/bin/abc')).toBe(
      'https://codeboard.tech',
    );
  });

  it('uses a real public request origin', () => {
    expect(canonicalOrigin('https://example.com/bin/abc')).toBe(
      'https://example.com',
    );
  });

  it('honours an explicit operator override', () => {
    const saved = process.env.CANONICAL_ORIGIN;
    try {
      process.env.CANONICAL_ORIGIN = 'https://docs.example.org/';
      expect(canonicalOrigin('https://example.com/x')).toBe('https://docs.example.org');
    } finally {
      if (saved === undefined) delete process.env.CANONICAL_ORIGIN;
      else process.env.CANONICAL_ORIGIN = saved;
    }
  });
});

describe('rate limiter (MAJOR-1)', () => {
  beforeEach(() => rateLimit.resetRateLimits());

  it('maps paths to the original per-path budgets', () => {
    expect(rateLimit.bucketForPath('/api/save')).toBe('save');
    expect(rateLimit.bucketForPath('/api/fetch')).toBe('fetch');
    expect(rateLimit.bucketForPath('/api/regenerate')).toBe('regen');
    expect(rateLimit.bucketForPath('/api/delete')).toBe('delete');
    expect(rateLimit.bucketForPath('/api/boards/delete')).toBe('delete');
    expect(rateLimit.bucketForPath('/api/search')).toBe('default');
    expect(rateLimit.RATE_LIMITS.regen.windowMs).toBe(120_000);
  });

  it('blocks the 21st save and exposes RateLimit-* headers', () => {
    let last = rateLimit.checkRateLimit('save', 'client-a');
    for (let i = 1; i < 20; i++) last = rateLimit.checkRateLimit('save', 'client-a');
    expect(last.success).toBe(true);
    expect(last.remaining).toBe(0);
    const blocked = rateLimit.checkRateLimit('save', 'client-a');
    expect(blocked.success).toBe(false);
    const headers = rateLimit.rateLimitHeaders(blocked);
    expect(headers['RateLimit-Limit']).toBe('20');
    expect(headers['RateLimit-Remaining']).toBe('0');
    expect(Number(headers['RateLimit-Reset'])).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps separate buckets per identity', () => {
    for (let i = 0; i < 20; i++) rateLimit.checkRateLimit('save', 'client-b');
    expect(rateLimit.checkRateLimit('save', 'client-c').success).toBe(true);
  });
});

// ---- Everything below uses mocked identity/store ----
let currentIdentity: { pid: string; userId: string; email?: string } | null = null;
let storeMock: Record<string, any> = {};
let inserted: any = null;
let updated: any = null;
let getBoardCalls = 0;

class MockNextResponse extends Response {
  static next() {
    return new MockNextResponse(null, { status: 200 });
  }
}

mock.module('next/server', () => ({
  NextRequest: Request,
  NextResponse: MockNextResponse,
}));

mock.module('../utils/supabase-server', () => ({
  getVerifiedUser: async () => currentIdentity,
  finalizeRouteResponse: (_req: Request, res: Response) => res,
  flushAuthHeaders: (_req: Request, res: Response) => res,
}));

mock.module('../utils/store', () => ({
  getStore: async () => storeMock,
}));

const deleteRoute = (await import('../pages/api/boards/delete')).default;
const updateRoute = (await import('../pages/api/boards/update')).default;
const createRoute = (await import('../pages/api/boards/create')).default;
const listRoute = (await import('../pages/api/boards/list')).default;
const ensureRoute = (await import('../pages/api/user/ensure')).default;
const migrateRoute = (await import('../pages/api/admin/migrate')).default;
const { guardApiRequest, isApiPath, PUBLIC_API_PATHS } = await import('../utils/api-guard');

const OWNER = { pid: 'provider-owner', userId: 'auth-owner', email: 'owner@example.test' };

beforeEach(() => {
  currentIdentity = null;
  inserted = null;
  updated = null;
  getBoardCalls = 0;
  rateLimit.resetRateLimits();
  storeMock = {
    getBoard: async () => { getBoardCalls++; return null; },
    deleteBoard: async () => {},
    updateBoard: async (_key: string, patch: any) => { updated = patch; },
    insertBoard: async (data: any) => { inserted = data; },
    listBoardsByAuthor: async () => [],
    listBoardsByMadeBy: async () => [],
    getUserById: async () => null,
    upsertUser: async () => {},
    countRows: async () => ({ users: 3, boards: 7 }),
    importRows: async () => ({ users: 0, boards: 0 }),
  };
});

describe('board authorization (BLOCKER-1)', () => {
  it('rejects unauthenticated delete before touching the store', async () => {
    const res = await deleteRoute(new Request(url('/api/boards/delete?key=victim')) as any);
    expect(res.status).toBe(401);
    expect((await json(res)).status).toBe(401);
    expect(getBoardCalls).toBe(0);
  });

  it('rejects unauthenticated update before touching the store', async () => {
    const res = await updateRoute(new Request(url('/api/boards/update'), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'victim', files: ['owned'] }),
    }) as any);
    expect(res.status).toBe(401);
    expect(getBoardCalls).toBe(0);
  });

  it('refuses to delete a board owned by someone else', async () => {
    currentIdentity = OWNER;
    storeMock.getBoard = async () => ({ key: 'victim', author: 'other-provider', madeBy: 'other-provider' });
    let deleted = false;
    storeMock.deleteBoard = async () => { deleted = true; };
    const res = await deleteRoute(new Request(url('/api/boards/delete?key=victim')) as any);
    expect(res.status).toBe(403);
    expect(deleted).toBe(false);
  });

  it('deletes a board owned by the verified identity', async () => {
    currentIdentity = OWNER;
    storeMock.getBoard = async () => ({ key: 'mine', author: OWNER.pid, madeBy: OWNER.pid });
    let deletedKey = '';
    storeMock.deleteBoard = async (key: string) => { deletedKey = key; };
    const res = await deleteRoute(new Request(url('/api/boards/delete?key=mine')) as any);
    expect(res.status).toBe(200);
    expect(deletedKey).toBe('mine');
  });

  it('ignores client key/author/madeBy when updating and preserves immutable fields', async () => {
    currentIdentity = OWNER;
    storeMock.getBoard = async () => ({
      key: 'mine', author: OWNER.pid, madeBy: OWNER.pid,
      createdAt: 1234, views: 9, name: 'old', files: [],
    });
    const res = await updateRoute(new Request(url('/api/boards/update'), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key: 'someone-elses-board',
        author: 'attacker',
        madeBy: 'attacker',
        createdAt: 0,
        views: 999,
        name: 'renamed',
        files: ['fixture'],
      }),
    }) as any);
    expect(res.status).toBe(200);
    expect(updated).toBeTruthy();
    expect(updated.key).toBe('mine');
    expect(updated.author).toBe(OWNER.pid);
    expect(updated.madeBy).toBe(OWNER.pid);
    expect(updated.createdAt).toBe(1234);
    expect(updated.views).toBe(9);
    expect(updated.name).toBe('renamed');
    expect(JSON.stringify(updated)).not.toContain('attacker');
  });

  it('ignores client key/author/madeBy when creating', async () => {
    currentIdentity = OWNER;
    const res = await createRoute(new Request(url('/api/boards/create'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key: 'squatted', author: 'attacker', madeBy: 'attacker', name: 'fixture',
      }),
    }) as any);
    expect(res.status).toBe(201);
    expect(inserted).toBeTruthy();
    expect(inserted.key).not.toBe('squatted');
    expect(inserted.key).toHaveLength(8);
    expect(inserted.author).toBe(OWNER.pid);
    expect(inserted.madeBy).toBe(OWNER.pid);
    expect((await json(res)).key).toBe(inserted.key);
  });
});

describe('identity and apiKey disclosure (BLOCKER-2)', () => {
  it('rejects unauthenticated board listing with an empty body shape', async () => {
    const res = await listRoute(new Request(url('/api/boards/list')) as any);
    expect(res.status).toBe(401);
    const body = await json(res);
    expect(body.bds).toEqual([]);
    expect(body.apiBds).toEqual([]);
  });

  it('rejects unauthenticated /api/user/ensure without any key', async () => {
    const res = await ensureRoute(new Request(url('/api/user/ensure')) as any);
    expect(res.status).toBe(401);
    const body = await json(res);
    expect(body.user).toBeNull();
    expect(JSON.stringify(body)).not.toContain('apiKey');
  });

  it('never returns the apiKey when the stored row belongs to another id', async () => {
    currentIdentity = OWNER;
    storeMock.getUserById = async () => ({ id: 'someone-else', apiKey: 'TEST_LEAK_SENTINEL' });
    const res = await ensureRoute(new Request(url('/api/user/ensure')) as any);
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain('apiKey');
    expect(raw).not.toContain('TEST_LEAK_SENTINEL');
  });

  it('returns the apiKey only to the verified owner of the row', async () => {
    currentIdentity = OWNER;
    storeMock.getUserById = async () => ({ id: OWNER.pid, apiKey: 'TEST_OWNER_SENTINEL' });
    const res = await ensureRoute(new Request(url('/api/user/ensure')) as any);
    const body = await json(res);
    expect(body.user.apiKey).toBe('TEST_OWNER_SENTINEL');
  });
});

describe('list bounds (MINOR-2)', () => {
  beforeEach(() => { currentIdentity = OWNER; });

  it('caps an oversized limit at 100', async () => {
    let args: any[] = [];
    storeMock.listBoardsByAuthor = async (...a: any[]) => { args = a; return []; };
    const res = await listRoute(new Request(url('/api/boards/list?mode=user&limit=1000')) as any);
    expect(res.status).toBe(200);
    expect(args[0]).toBe(OWNER.pid);
    expect(args[1]).toBe(100);
  });

  it('rejects non-positive, fractional and NaN limits/offsets', async () => {
    for (const q of ['limit=0', 'limit=-1', 'limit=1.5', 'limit=NaN', 'offset=0', 'offset=-4', 'offset=abc']) {
      const res = await listRoute(new Request(url(`/api/boards/list?${q}`)) as any);
      expect(res.status, q).toBe(400);
    }
  });
});

describe('/api edge gate (BLOCKER-1 / MAJOR-1)', () => {
  it('recognises only the four public API paths', () => {
    expect(isApiPath('/api')).toBe(true);
    expect(isApiPath('/api/ping')).toBe(true);
    expect(['/api', '/api/ping', '/api/teapot', '/api/og'].every((p) => PUBLIC_API_PATHS.has(p))).toBe(true);
    expect(isApiPath('/api/boards/delete')).toBe(true);
    expect(isApiPath('/boards')).toBe(false);
  });

  it('blocks a cookie-less non-public API request with 401', async () => {
    const res = (await guardApiRequest(new Request(url('/api/boards/delete?key=x'))))!.blocked!;
    expect(res.status).toBe(401);
    expect((await json(res)).from).toBe('MIDDLEWARE');
  });

  it('blocks a forged cookie that cannot be verified', async () => {
    const req = new Request(url('/api/boards/list'), {
      headers: { cookie: 'sb-access-token=forged' },
    });
    currentIdentity = null;
    const res = (await guardApiRequest(req)).blocked!;
    expect(res.status).toBe(401);
  });

  it('accepts a verified cookie and a legacy Authorization header', async () => {
    currentIdentity = OWNER;
    const cookieReq = new Request(url('/api/boards/list'), {
      headers: { cookie: 'sb-access-token=valid' },
    });
    expect((await guardApiRequest(cookieReq)).blocked).toBeNull();

    const headerReq = new Request(url('/api/boards/delete?key=x'), {
      headers: { authorization: 'fixture-api-key' },
    });
    const result = await guardApiRequest(headerReq);
    expect(result.blocked).toBeNull();
    expect(result.headers['RateLimit-Limit']).toBe('10');
  });

  it('rate limits the delete path after 10 requests and returns 429 with headers', async () => {
    for (let i = 0; i < 10; i++) expect((await guardApiRequest(deleteReq())).blocked).toBeNull();
    const blocked = (await guardApiRequest(deleteReq())).blocked!;
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('RateLimit-Limit')).toBe('10');
    expect(blocked.headers.get('RateLimit-Remaining')).toBe('0');
    expect(blocked.headers.get('RateLimit-Reset')).toBeTruthy();
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
  });

  it('keeps /api/ping public until the default 60/min budget is spent', async () => {
    for (let i = 0; i < 60; i++) expect((await guardApiRequest(pingReq())).blocked).toBeNull();
    const blocked = (await guardApiRequest(pingReq())).blocked!;
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('RateLimit-Limit')).toBe('60');
  });
});

describe('migration endpoint guard (MAJOR-2)', () => {
  const savedToken = process.env.MIGRATION_ADMIN_TOKEN;

  it('is disabled without MIGRATION_ADMIN_TOKEN', async () => {
    delete process.env.MIGRATION_ADMIN_TOKEN;
    const res = await migrateRoute(new Request(url('/api/admin/migrate')) as any);
    expect(res.status).toBe(401);
  });

  it('requires the exact token and never mutates on GET', async () => {
    process.env.MIGRATION_ADMIN_TOKEN = 'fixture-admin-token';
    const wrong = await migrateRoute(new Request(url('/api/admin/migrate'), {
      headers: { authorization: 'wrong-token' },
    }) as any);
    expect(wrong.status).toBe(401);

    let imported = false;
    storeMock.importRows = async () => { imported = true; return { users: 0, boards: 0 }; };
    const ok = await migrateRoute(new Request(url('/api/admin/migrate'), {
      headers: { authorization: 'fixture-admin-token' },
    }) as any);
    expect(ok.status).toBe(200);
    expect((await json(ok)).counts).toEqual({ users: 3, boards: 7 });
    expect(imported).toBe(false);

    if (savedToken === undefined) delete process.env.MIGRATION_ADMIN_TOKEN;
    else process.env.MIGRATION_ADMIN_TOKEN = savedToken;
  });
});
