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

  const store = await getStore();
  const keys = await store.listAllBoardKeys();

  return new Response(JSON.stringify({ keys: keys, status: 200 }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' } });
}
