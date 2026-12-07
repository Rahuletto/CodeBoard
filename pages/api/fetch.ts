import { NextRequest, NextResponse } from 'next/server';
import { AESDecrypt } from '../../utils/aes';
import { getStore } from '../../utils/store';
import { Board, BoardFile } from '../../utils/types/board';
import { User } from '../../utils/types/user';

export type FetchResponse = {
  name: string;
  description: string;
  files: BoardFile[];
  key: string;
  encrypt: boolean;
  autoVanish: boolean;
  fork: { status: boolean; key: string; name: string } | undefined;
  author: string;
  bot: boolean;
  createdAt: number;
  status: number;
};

export const config = { runtime: 'edge' };

export default async function GET(req: NextRequest) {
  const res = NextResponse.next();

  if (req.method != 'GET')
    return new Response(JSON.stringify({ message: 'Invaid Method ! EXPECTED: GET method.', status: 405 }), {
      status: 405,
      headers: { 'content-type': 'application/json' },
    });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  const authorization = req.headers.get('authorization');
  const apikey = authorization || searchParams.get('key');

  const store = await getStore();
  let token = null;
  if (apikey) token = await store.getUserByApiKey(apikey);

  if (!token && authorization != process.env.NEXT_PUBLIC_KEY)
    return new Response(JSON.stringify({ message: 'Not Authorized !', status: 401 }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });

  let boardRaw: Board | null = await store.getBoard(id);

  if (!boardRaw)
    return new Response(JSON.stringify({ message: 'NOT FOUND. Try a valid board id', status: 404 }), {
      status: 404,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' },
    });

  if (
    (Number(boardRaw.createdAt) + 86400 * 1000 < Date.now() && boardRaw?.autoVanish) ||
    (boardRaw?.files?.length ?? 0) == 0
  ) {
    await store.deleteBoard(boardRaw.key);
    return new Response(JSON.stringify({ message: 'NOT FOUND. Try a valid board id', status: 404 }), {
      status: 404,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' },
    });
  }

  let board: any = {
    name: boardRaw.name,
    description: boardRaw.description,
    files: boardRaw.files,
    key: boardRaw.key,
    encrypt: boardRaw.encrypt,
    autoVanish: boardRaw.autoVanish,
    fork: boardRaw.fork,
    author: boardRaw?.author?.startsWith('bot') ? 'bot' : boardRaw.author,
    bot: boardRaw?.author?.startsWith('bot') ? true : false,
    madeBy: (boardRaw as any).madeBy,
    createdAt: boardRaw.createdAt,
    status: 200,
  };

  if ((token || authorization == process.env.NEXT_PUBLIC_KEY) && boardRaw) {
    try {
      let decryptedFiles: BoardFile[] = [];
      if (boardRaw.encrypt) {
        for (const f of boardRaw.files as BoardFile[]) {
          decryptedFiles.push({
            name: f.name,
            language: f.language,
            value: await AESDecrypt(f.value),
            terminal: f.terminal ? await AESDecrypt(f.terminal) : null,
          });
        }
      } else decryptedFiles = boardRaw.files as BoardFile[];
      board.files = decryptedFiles;
      board.views = (boardRaw as any).views ?? 0;
      try { await store.incrementView(boardRaw.key); } catch {}
    } catch (err) {
      console.warn(err);
      return new Response(JSON.stringify({ message: 'Server Error while parsing encrypt files ! Contact the owner', errorCode: 'ENCRPT_ERR', status: 500 }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(board), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' },
    });
  }
  // If not authorized, still return board without decryption? Original returns nothing (undefined). Keep minimal: return board basic.
  return new Response(JSON.stringify(board), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=1200, stale-while-revalidate=600' },
  });
}
