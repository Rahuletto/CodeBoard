import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/supabase-server';
import { badRequestResponse, forbiddenResponse, notFoundResponse, unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

// Fields a signed-in board owner may change. `key`, `author`, `madeBy`,
// `views` and `createdAt` are deliberately not client-editable.
const EDITABLE_FIELDS = ['name', 'description', 'files', 'encrypt', 'autoVanish', 'fork'] as const;

export default async function PATCH(req: NextRequest) {
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, unauthorizedResponse());

  const body = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!body || typeof body !== 'object' || !body.key) {
    return finalizeRouteResponse(req, badRequestResponse('Missing board key'));
  }

  const store = await getStore();
  const board = await store.getBoard(body.key);
  if (!board) return finalizeRouteResponse(req, notFoundResponse());

  // Ownership is derived from the verified Supabase identity. Client-supplied
  // key/author/madeBy in the body can never transfer or spoof a board.
  if (board.author !== identity.pid && board.madeBy !== identity.pid) {
    return finalizeRouteResponse(req, forbiddenResponse());
  }

  const patch: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) patch[field] = body[field];
  }
  patch.author = board.author;
  patch.madeBy = board.madeBy;
  patch.key = board.key;
  patch.createdAt = board.createdAt;
  patch.views = board.views;

  await store.updateBoard(board.key, patch as never);
  return finalizeRouteResponse(
    req,
    new Response(JSON.stringify({ status: 200 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
}
