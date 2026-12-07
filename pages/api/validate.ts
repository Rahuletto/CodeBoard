import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  const res = NextResponse.next();
  if (req.method != 'GET')
    return new Response(JSON.stringify({ message: 'Invaid Method ! EXPECTED: GET method.', status: 405 }), { status: 405, headers: { 'content-type': 'application/json' } });

  const { searchParams } = new URL(req.url);
  const authorization = req.headers.get('authorization');
  const apikey = authorization || searchParams.get('key');
  const store = await getStore();
  const token = await store.getUserByApiKey(apikey);

  if (token)
    return new Response(JSON.stringify({ message: 'VALID. This api key is valid', valid: true, status: 200 }), { status: 200, headers: { 'content-type': 'application/json' } });
  else
    return new Response(JSON.stringify({ message: 'NOT_VALID. This api key is invalid', valid: false, status: 404 }), { status: 404, headers: { 'content-type': 'application/json' } });
}
