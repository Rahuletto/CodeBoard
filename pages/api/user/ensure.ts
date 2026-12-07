import { NextRequest, NextResponse } from 'next/server';
import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { getStore } from '../../utils/store';
import PBKDF2 from '../../utils/encrypt';

function generateUUID() {
  var d = new Date().getTime();
  var uuid = 'codeboard_api.xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = (d + Math.random() * 16) % 16 | 0;
    d = Math.floor(d / 16);
    return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
  return uuid;
}

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return new Response(JSON.stringify({ user: null }), { status: 200, headers: { 'content-type': 'application/json' } });

  const store = await getStore();
  const id = session.user.user_metadata.provider_id;
  let user = await store.getUserById(id);
  if (!user) {
    const key = generateUUID();
    user = {
      id,
      email: PBKDF2(session.user.email),
      name: session.user.user_metadata.name,
      image: session.user.user_metadata.avatar_url ?? '',
      apiKey: key,
      verified: false,
    };
    await store.upsertUser(user);
  }
  return new Response(JSON.stringify({ user }), { status: 200, headers: { 'content-type': 'application/json' } });
}
