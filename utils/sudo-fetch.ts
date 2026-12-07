import { Board, BoardFile } from './types/board';
import { AESDecrypt } from './aes';
import { FetchResponse } from '../pages/api/fetch';
import { getStore } from './store';

// Server-side (SSR) board fetch: read the DO directly and decrypt if needed.
// Client-side (browser): the DO is unreachable from the browser, so go
// through /api/fetch (which decrypts when authorized with NEXT_PUBLIC_KEY).
// The `supabase` argument is kept for call-site compatibility; it is no
// longer used to read board data (Supabase holds no board rows anymore).
export async function sudoFetch(
  supabase: any,
  id: string,
  client: boolean = false,
): Promise<false | FetchResponse> {
  if (client) {
    try {
      const res = await fetch(`/api/fetch?id=${encodeURIComponent(id)}`, {
        headers: { authorization: process.env.NEXT_PUBLIC_KEY || '' },
      });
      if (!res.ok) return false;
      const board = (await res.json()) as FetchResponse;
      if (!board || board.status !== 200) return false;
      return board;
    } catch {
      return false;
    }
  }

  const store = await getStore();
  let board: Board = await store.getBoard(id);

  if (!board) return false;
  else {
    if (
      (Number(board.createdAt) + 86400 * 1000 < Date.now() &&
        board?.autoVanish) ||
      (board?.files?.length ?? 0) == 0
    ) {
      await store.deleteBoard(board.key);
      return false;
    } else {
      let decryptedFiles: BoardFile[] = [];
      let resBoard: any = {
        name: board.name,
        description: board.description,
        files: board.files,
        key: board.key,
        encrypt: board.encrypt,
        autoVanish: board.autoVanish,
        fork: board.fork,
        author: board?.author?.startsWith('bot') ? 'bot' : board.author,
        bot: board?.author?.startsWith('bot') ? true : false,
        madeBy: (board as any).madeBy,
        createdAt: board.createdAt,
        views: (board as any).views ?? 0,
        status: 200,
      };

      if (board.encrypt) {
        for (const f of board.files as BoardFile[]) {
          decryptedFiles.push({
            name: f.name,
            language: f.language,
            value: await AESDecrypt(f.value),
            terminal: f.terminal ? await AESDecrypt(f.terminal) : null,
          });
        }
      } else decryptedFiles = board.files as BoardFile[];

      resBoard.files = decryptedFiles;
      return resBoard;
    }
  }
}
