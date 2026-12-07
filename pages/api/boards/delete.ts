import { NextRequest, NextResponse } from 'next/server';
import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

export default async function DELETE(req: NextRequest) {
  const res = NextResponse.next();
  const { searchParams } = new URL(req.url);
  const key = searchParams.get('key');
  const store = await getStore();
  await store.deleteBoard(key);
  return new Response(JSON.stringify({ status: 200 }), { status: 200, headers: { 'content-type': 'application/json' } });
}
