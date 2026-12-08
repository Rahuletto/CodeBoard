// Shared helper for the two board-creation call sites. The server generates
// the canonical board key (utils/makeid in the create route) and returns it as
// `key`; a locally generated key sent in the request is intentionally ignored.
// Callers must navigate/copy the server key or they send users to a 404.
export type CreateBoardResponse = { key?: unknown; board?: unknown; status?: unknown };

const KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** The authoritative key from a successful /api/boards/create response. */
export function createdBoardKey(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const key = (payload as CreateBoardResponse).key;
  return typeof key === 'string' && KEY_PATTERN.test(key) ? key : null;
}

/** Absolute URL of the newly created board, using the server-generated key. */
export function createdBoardUrl(payload: unknown, origin: string): string | null {
  const key = createdBoardKey(payload);
  if (!key) return null;
  return `${String(origin).replace(/\/+$/, '')}/bin/${key}`;
}
