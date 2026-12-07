import { NextRequest, NextResponse } from 'next/server';
import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { getStore } from '../../utils/store';
import makeid from '../../utils/makeid';

export const config = { runtime: 'edge' };

export default async function POST(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });
  const { data: { session } } = await supabase.auth.getSession();

  const body = await req.json();
  const key = body.key || makeid(8);
  const store = await getStore();
  const author = session ? session.user.user_metadata.provider_id : (body.author ?? null);

  const data = {
    name: body.name || 'Untitled',
    description: body.description || 'No Description',
    files: body.files || [],
    key,
    encrypt: !!body.encrypt,
    autoVanish: !!body.autoVanish,
    fork: body.fork ?? null,
    createdAt: body.createdAt || Date.now(),
    author,
    madeBy: body.madeBy ?? (session ? session.user.user_metadata.provider_id : null),
  };

  await store.insertBoard(data as any);
  return new Response(JSON.stringify({ message: 'Successfully created a board', board: `/bin/${key}`, key, status: 201, created: true }), {
    status: 201, headers: { 'content-type': 'application/json' },
  });
}
