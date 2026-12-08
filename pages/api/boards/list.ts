import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser, identitySubjects } from '../../../utils/supabase-server';
import { badRequestResponse, jsonResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

const MAX_LIMIT = 100;

function parsePositive(param: string | null, name: string): number | undefined | Response {
  if (param === null || param === '') return undefined;
  const value = Number(param);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
    return badRequestResponse(`Invalid ${name}: must be a positive integer`);
  }
  return value;
}

export default async function GET(req: NextRequest) {
  const identity = await getVerifiedUser(req);
  if (!identity) {
    // Never expose another caller's board rows; keep the existing body shape.
    return finalizeRouteResponse(req, jsonResponse({ bds: [], apiBds: [], status: 401 }, 401));
  }

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'user';

  const limit = parsePositive(searchParams.get('limit'), 'limit');
  if (limit instanceof Response) return finalizeRouteResponse(req, limit);
  const offset = parsePositive(searchParams.get('offset'), 'offset');
  if (offset instanceof Response) return finalizeRouteResponse(req, offset);

  // A single authenticated request may not drain the whole DO.
  const lim = Math.min(typeof limit === 'number' ? limit : MAX_LIMIT, MAX_LIMIT);
  const off = typeof offset === 'number' ? offset : undefined;

  const store = await getStore();
  const pid = identity.pid;
  // Include legacy provider-id ownership only when Supabase Auth attested it.
  const subjects = identitySubjects(identity);
  const bds: unknown[] = [];
  const apiBds: unknown[] = [];
  const seenUser = new Set<string>();
  const seenApi = new Set<string>();
  for (const subject of subjects) {
    if (mode === 'all' || mode === 'user') {
      for (const board of await store.listBoardsByAuthor(subject, lim, off)) {
        const key = (board as { key?: unknown })?.key;
        if (typeof key === 'string' && !seenUser.has(key)) {
          seenUser.add(key);
          bds.push(board);
        }
      }
    }
    if (mode === 'all' || mode === 'api') {
      for (const board of await store.listBoardsByMadeBy(subject, lim, off)) {
        const key = (board as { key?: unknown })?.key;
        if (typeof key === 'string' && !seenApi.has(key)) {
          seenApi.add(key);
          apiBds.push(board);
        }
      }
    }
  }
  return finalizeRouteResponse(req, jsonResponse({ bds, apiBds, pid }));
}
