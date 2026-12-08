import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser } from '../../../utils/auth-server';
import { unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';
import makeid from '../../../utils/makeid';
import { AESEncrypt, hasAESPassphrase } from '../../../utils/aes-server';

export const config = { runtime: 'edge' };

export default async function POST(req: NextRequest) {
  // Identity comes from a verified better-auth session, never from the request
  // body. Client-supplied key/author/madeBy are ignored to prevent key
  // squatting and attribution spoofing.
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, unauthorizedResponse());

  const body = (await req.json().catch(() => ({}))) as Record<string, any>;
  const key = makeid(8);
  const store = await getStore();

  const encrypt = !!body.encrypt;
  // Client files are plaintext now. Encrypt here, on the server, when the
  // board is marked encrypted. The passphrase never leaves the server.
  let files = Array.isArray(body.files) ? body.files : [];
  if (encrypt) {
    if (!hasAESPassphrase()) {
      return finalizeRouteResponse(
        req,
        new Response(
          JSON.stringify({ message: 'Server encryption is not configured', errorCode: 'ENCRPT_ERR', status: 500 }),
          { status: 500, headers: { 'content-type': 'application/json' } },
        ),
      );
    }
    try {
      files = await Promise.all(
        files.map(async (f: any) => ({
          ...f,
          value: await AESEncrypt(String(f?.value ?? '')),
          terminal: await AESEncrypt(f?.terminal || ''),
        })),
      );
    } catch (err) {
      console.error(err);
      return finalizeRouteResponse(
        req,
        new Response(
          JSON.stringify({ message: 'Failed to encrypt board files', errorCode: 'ENCRPT_ERR', status: 500 }),
          { status: 500, headers: { 'content-type': 'application/json' } },
        ),
      );
    }
  }

  const data = {
    name: body.name || 'Untitled',
    description: body.description || 'No Description',
    files,
    key,
    encrypt,
    autoVanish: !!body.autoVanish,
    fork: body.fork ?? null,
    createdAt: body.createdAt || Date.now(),
    author: identity.pid,
    madeBy: identity.pid,
  };

  await store.insertBoard(data as any);
  return finalizeRouteResponse(
    req,
    new Response(
      JSON.stringify({ message: 'Successfully created a board', board: `/bin/${key}`, key, status: 201, created: true }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    ),
  );
}
