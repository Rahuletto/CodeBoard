// Client-safe board fetch. This module must stay free of server-only imports
// (the AES module and the Durable Object store) so it is safe to bundle.
import type { FetchResponse } from '../pages/api/fetch';

export async function fetchBoardFromApi(
  id: string,
): Promise<false | FetchResponse> {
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
