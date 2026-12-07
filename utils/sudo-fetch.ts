import { Board, BoardFile } from './types/board';
import { AESDecrypt } from './aes';
import { FetchResponse } from '../pages/api/fetch';
import { getStore } from './store';

export async function sudoFetch(
  supabase: any,
  id: string,
  client: boolean = false,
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
        status: 200,
      };

      if (board.encrypt) {
        board.files.forEach((f: any) => {
          decryptedFiles.push({
            name: f.name,
            language: f.language,
            value: AESDecrypt(f.value),
            terminal: f.terminal ? AESDecrypt(f?.terminal) : null,
          });
        });
      } else decryptedFiles = board.files as BoardFile[];

      resBoard.files = decryptedFiles;
      return resBoard;
    }
  }
}
