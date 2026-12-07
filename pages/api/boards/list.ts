import { NextRequest, NextResponse } from 'next/server';
import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return new Response(JSON.stringify({ bds: [], apiBds: [] }), { status: 200, headers: { 'content-type': 'application/json' } });

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'user';
  const store = await getStore();
  const pid = session.user.user_metadata.provider_id;
  let bds = [];
  let apiBds = [];
  if (mode === 'all' || mode === 'user') {
    bds = await store.listBoardsByAuthor(pid);
  }
  if (mode === 'all' || mode === 'api') {
    apiBds = await store.listBoardsByMadeBy(pid);
  }
  return new Response(JSON.stringify({ bds, apiBds, pid }), { status: 200, headers: { 'content-type': 'application/json' } });
}
