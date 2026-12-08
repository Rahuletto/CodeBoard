import { Board, BoardFile } from './types/board';
import { AESDecrypt } from './aes-server';
import type { FetchResponse } from '../pages/api/fetch';
import { getStore } from './store';

// Server-only (SSR) board fetch: read the DO directly and decrypt if needed.
// Browser code must use utils/fetch-board.ts instead; importing this module
// from a client component would bundle the AES module and the DO store into
// the client. The `supabase` argument is kept for call-site compatibility; it
// is no longer used to read board data (Supabase holds no board rows anymore).
export async function sudoFetch(
  supabase: any,
  id: string,
): Promise<false | FetchResponse> {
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
