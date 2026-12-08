import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/supabase-server';
import { badRequestResponse, forbiddenResponse, notFoundResponse, unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

export default async function DELETE(req: NextRequest) {
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, unauthorizedResponse());

  const { searchParams } = new URL(req.url);
  const key = searchParams.get('key');
  if (!key) return finalizeRouteResponse(req, badRequestResponse('Missing board key'));

  const store = await getStore();
  const board = await store.getBoard(key);
  if (!board) return finalizeRouteResponse(req, notFoundResponse());

  // Ownership is derived from the verified Supabase identity. A caller may
  // not delete someone else's board, regardless of any client-supplied key.
  if (board.author !== identity.pid && board.madeBy !== identity.pid) {
    return finalizeRouteResponse(req, forbiddenResponse());
  }

  await store.deleteBoard(key);
  return finalizeRouteResponse(
    req,
    new Response(JSON.stringify({ status: 200 }), { status: 200, headers: { 'content-type': 'application/json' } }),
  );
}
