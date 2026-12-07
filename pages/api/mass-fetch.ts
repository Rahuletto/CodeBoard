import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

export default async function FETCH(req: NextRequest) {
  const res = NextResponse.next();
  if (req.method != 'GET')
    return new Response(JSON.stringify({ message: 'Invaid Method ! EXPECTED: GET method.', status: 405 }), { status: 405, headers: { 'content-type': 'application/json' } });

  const authorization = req.headers.get('authorization');
  if (authorization != process.env.NEXT_PUBLIC_KEY)
    return new Response(JSON.stringify({ message: 'Not Authorized !', status: 401 }), { status: 401 });

  const { searchParams } = new URL(req.url);
  const store = await getStore();

  // Cursor pagination: ?limit=<n>&cursor=<last-key> -> { keys, nextCursor, status }
  // Back-compat: no params -> all keys as { keys, status }.
  const rawLimit = searchParams.get('limit');
  if (rawLimit !== null) {
    const limit = Math.min(Math.max(parseInt(rawLimit, 10) || 100, 1), 5000);
    const cursor = searchParams.get('cursor');
    const { keys, nextCursor } = await store.listBoardKeysPage(limit, cursor);
    return new Response(JSON.stringify({ keys, nextCursor, status: 200 }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' } });
  }

  const keys = await store.listAllBoardKeys();
  return new Response(JSON.stringify({ keys: keys, status: 200 }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' } });
}
