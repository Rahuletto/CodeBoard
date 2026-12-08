import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/supabase-server';
import { jsonResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';
import PBKDF2 from '../../../utils/encrypt';

function generateUUID() {
  var d = new Date().getTime();
  var uuid = 'codeboard_api.xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = (d + Math.random() * 16) % 16 | 0;
    d = Math.floor(d / 16);
    return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
  return uuid;
}

// Strip the API key by default. It is only ever returned to the verified
// owner of the row, never to a caller carrying a forged cookie.
function publicUser(user: Record<string, unknown>, revealApiKey: boolean) {
  const { apiKey, ...rest } = user;
  return revealApiKey ? { ...rest, apiKey } : rest;
}

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  // getUser() revalidates the token with Supabase Auth. getSession() only
  // decodes an untrusted cookie and must never gate this endpoint.
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, jsonResponse({ user: null }, 401));

  const store = await getStore();
  const id = identity.pid;
  let user = await store.getUserById(id);
  if (!user) {
    user = {
      id,
      email: PBKDF2(identity.email ?? ''),
      name: identity.name ?? '',
      image: identity.avatarUrl ?? '',
      apiKey: generateUUID(),
      verified: false,
    };
    await store.upsertUser(user);
  }

  // Reveal the key only to the verified identity that owns this row.
  const isOwner = user.id === id && identity.userId.length > 0;
  return finalizeRouteResponse(req, jsonResponse({ user: publicUser(user as unknown as Record<string, unknown>, isOwner) }));
}
