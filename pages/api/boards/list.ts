import { NextRequest, NextResponse } from 'next/server';
import { createRouteSupabaseClient } from '../../../utils/supabase-server';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  const supabase = createRouteSupabaseClient(req);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return new Response(JSON.stringify({ bds: [], apiBds: [] }), { status: 200, headers: { 'content-type': 'application/json' } });

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'user';
  const limitParam = parseInt(searchParams.get('limit') || '', 10);
  const offsetParam = parseInt(searchParams.get('offset') || '', 10);
  const lim = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined;
  const off = Number.isFinite(offsetParam) && offsetParam > 0 ? offsetParam : undefined;
  const store = await getStore();
  const pid = session.user.user_metadata.provider_id;
  let bds = [];
  let apiBds = [];
  if (mode === 'all' || mode === 'user') {
    bds = await store.listBoardsByAuthor(pid, lim, off);
  }
  if (mode === 'all' || mode === 'api') {
    apiBds = await store.listBoardsByMadeBy(pid, lim, off);
  }
  return new Response(JSON.stringify({ bds, apiBds, pid }), { status: 200, headers: { 'content-type': 'application/json' } });
}
