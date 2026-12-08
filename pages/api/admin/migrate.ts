import { NextRequest } from 'next/server';
import { finalizeRouteResponse } from '../../../utils/supabase-server';
import { badRequestResponse, jsonResponse, unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

const MAX_ROWS_PER_REQUEST = 5000;

function isAdmin(req: NextRequest): boolean {
  const token = process.env.MIGRATION_ADMIN_TOKEN;
  if (!token) return false;
  return req.headers.get('authorization') === token;
}

/**
 * One-off Supabase -> Durable Object import endpoint. Disabled unless the
 * MIGRATION_ADMIN_TOKEN Worker secret is set, and always requires that token
 * in the Authorization header. The local script in scripts/ is the client.
 */
export default async function handler(req: NextRequest) {
  if (!isAdmin(req)) return finalizeRouteResponse(req, unauthorizedResponse());

  const store = await getStore();
  if (req.method === 'GET') {
    const counts = await store.countRows();
    return finalizeRouteResponse(req, jsonResponse({ status: 200, counts }));
  }
  if (req.method !== 'POST') {
    return finalizeRouteResponse(req, jsonResponse({ message: 'Method Not Allowed', status: 405 }, 405));
  }

  const body = (await req.json().catch(() => null)) as
    | { users: unknown[]; boards: unknown[] }
    | null;
  if (!body || !Array.isArray(body.users) || !Array.isArray(body.boards)) {
    return finalizeRouteResponse(req, badRequestResponse('Expected { users: [], boards: [] }'));
  }
  if (body.users.length > MAX_ROWS_PER_REQUEST || body.boards.length > MAX_ROWS_PER_REQUEST) {
    return finalizeRouteResponse(req, badRequestResponse('Too many rows; batch the import'));
  }

  const imported = await store.importRows(body.users, body.boards);
  const counts = await store.countRows();
  return finalizeRouteResponse(req, jsonResponse({ status: 200, imported, counts }));
}
