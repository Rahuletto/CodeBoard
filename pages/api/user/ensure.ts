import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser, identitySubjects } from '../../../utils/auth-server';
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
  // getVerifiedUser revalidates the session with better-auth. getSession() only
  // decodes an untrusted cookie and must never gate this endpoint.
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, jsonResponse({ user: null }, 401));

  const store = await getStore();
  const id = identity.pid;
  // Legacy rows were keyed by provider id. Only look those up when better-auth
  // Auth itself attested the provider id in user.identities — never from
  // user_metadata, which the caller can edit at will.
  const subjects = identitySubjects(identity);
  let user: Record<string, any> | null = null;
  for (const subject of subjects) {
    const found = await store.getUserById(subject);
    if (found) {
      user = found as Record<string, any>;
      break;
    }
  }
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

  // Reveal the key only when the stored row belongs to one of the verified
  // subjects. A mutated user_metadata.provider_id cannot satisfy this test.
  const isOwner = identity.userId.length > 0 && subjects.includes(String(user.id));
  return finalizeRouteResponse(req, jsonResponse({ user: publicUser(user as unknown as Record<string, unknown>, isOwner) }));
}
