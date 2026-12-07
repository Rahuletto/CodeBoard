import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '../../../utils/store';

export const config = { runtime: 'edge' };

export default async function PATCH(req: NextRequest) {
  const body = await req.json();
  const store = await getStore();
  await store.updateBoard(body.key, body);
  return new Response(JSON.stringify({ status: 200 }), { status: 200, headers: { 'content-type': 'application/json' } });
}
