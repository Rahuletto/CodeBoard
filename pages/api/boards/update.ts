import { NextRequest } from 'next/server';
import { finalizeRouteResponse, getVerifiedUser, identityOwnsBoard } from '../../../utils/supabase-server';
import { badRequestResponse, forbiddenResponse, notFoundResponse, unauthorizedResponse } from '../../../utils/api-responses';
import { getStore } from '../../../utils/store';
import { AESDecrypt, AESEncrypt, hasAESPassphrase } from '../../../utils/aes-server';

export const config = { runtime: 'edge' };

const encryptFiles = async (files: any[]) =>
  Promise.all(
    files.map(async (f: any) => ({
      ...f,
      value: await AESEncrypt(String(f?.value ?? '')),
      terminal: await AESEncrypt(f?.terminal || ''),
    })),
  );
const decryptFiles = async (files: any[]) =>
  Promise.all(
    files.map(async (f: any) => ({
      ...f,
      value: await AESDecrypt(f.value),
      terminal: f.terminal ? await AESDecrypt(f.terminal) : null,
    })),
  );

// Fields a signed-in board owner may change. `key`, `author`, `madeBy`,
// `views` and `createdAt` are deliberately not client-editable.
const EDITABLE_FIELDS = ['name', 'description', 'files', 'encrypt', 'autoVanish', 'fork'] as const;

export default async function PATCH(req: NextRequest) {
  const identity = await getVerifiedUser(req);
  if (!identity) return finalizeRouteResponse(req, unauthorizedResponse());

  const body = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!body || typeof body !== 'object' || !body.key) {
    return finalizeRouteResponse(req, badRequestResponse('Missing board key'));
  }

  const store = await getStore();
  const board = await store.getBoard(body.key);
  if (!board) return finalizeRouteResponse(req, notFoundResponse());

  // Ownership uses immutable verified subjects (auth UUID + attested provider
  // ids), never user_metadata or client-supplied author/madeBy.
  if (!identityOwnsBoard(board, identity)) {
    return finalizeRouteResponse(req, forbiddenResponse());
  }

  const patch: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) patch[field] = body[field];
  }
  patch.author = board.author;
  patch.madeBy = board.madeBy;
  patch.key = board.key;
  patch.createdAt = board.createdAt;
  patch.views = board.views;

  // Files arriving from the client are plaintext. Encrypt them server-side
  // when the resulting board is encrypted (and decrypt if encryption is
  // switched off), keeping the passphrase on the server only.
  const has = (f: string) => Object.prototype.hasOwnProperty.call(body, f);
  const nextEncrypt = has('encrypt') ? !!body.encrypt : !!board.encrypt;

  try {
    if (has('files')) {
      if (nextEncrypt) {
        if (!hasAESPassphrase()) {
          return finalizeRouteResponse(
            req,
            new Response(
              JSON.stringify({ message: 'Server encryption is not configured', errorCode: 'ENCRPT_ERR', status: 500 }),
              { status: 500, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        patch.files = await encryptFiles((patch.files as any[]) || []);
      }
    } else if (nextEncrypt !== !!board.encrypt) {
      // encrypt flag toggled without new files: migrate the stored files.
      if (nextEncrypt) {
        if (!hasAESPassphrase()) {
          return finalizeRouteResponse(
            req,
            new Response(
              JSON.stringify({ message: 'Server encryption is not configured', errorCode: 'ENCRPT_ERR', status: 500 }),
              { status: 500, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        patch.files = await encryptFiles(board.files || []);
      } else {
        patch.files = await decryptFiles(board.files || []);
      }
    }
  } catch (err) {
    console.error(err);
    return finalizeRouteResponse(
      req,
      new Response(
        JSON.stringify({ message: 'Failed to process board files', errorCode: 'ENCRPT_ERR', status: 500 }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      ),
    );
  }

  await store.updateBoard(board.key, patch as never);
  return finalizeRouteResponse(
    req,
    new Response(JSON.stringify({ status: 200 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
}
