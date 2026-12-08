import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/supabase-server';
import { unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';
import makeid from '../../../utils/makeid';

export const config = { runtime: 'edge' };

export default async function POST(req: NextRequest) {
  // Identity comes from a verified Supabase token, never from the request
  // body. Client-supplied key/author/madeBy are ignored to prevent key
  // squatting and attribution spoofing.
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, unauthorizedResponse());

  const body = (await req.json().catch(() => ({}))) as Record<string, any>;
  const key = makeid(8);
  const store = await getStore();

  const data = {
    name: body.name || 'Untitled',
    description: body.description || 'No Description',
    files: body.files || [],
    key,
    encrypt: !!body.encrypt,
    autoVanish: !!body.autoVanish,
    fork: body.fork ?? null,
    createdAt: body.createdAt || Date.now(),
    author: identity.pid,
    madeBy: identity.pid,
  };

  await store.insertBoard(data as any);
  return finalizeRouteResponse(
    req,
    new Response(
      JSON.stringify({ message: 'Successfully created a board', board: `/bin/${key}`, key, status: 201, created: true }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    ),
  );
}
