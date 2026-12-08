import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/supabase-server';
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
  let bds: unknown[] = [];
  let apiBds: unknown[] = [];
  if (mode === 'all' || mode === 'user') {
    bds = await store.listBoardsByAuthor(pid, lim, off);
  }
  if (mode === 'all' || mode === 'api') {
    apiBds = await store.listBoardsByMadeBy(pid, lim, off);
  }
  return finalizeRouteResponse(req, jsonResponse({ bds, apiBds, pid }));
}
