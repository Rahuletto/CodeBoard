import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

// Public full-text search over board name/description/files (DO FTS5).
// Returns metadata only (no file contents) to avoid leaking snippet bodies.
export default async function GET(req: NextRequest) {
  if (req.method != 'GET')
    return new Response(JSON.stringify({ message: 'Invaid Method ! EXPECTED: GET method.', status: 405 }), { status: 405, headers: { 'content-type': 'application/json' } });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') || '';
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10) || 20, 1), 100);
  const offset = Math.max(parseInt(searchParams.get('offset') || '0', 10) || 0, 0);

  const store = await getStore();
  const boards = await store.searchBoards(q, limit, offset);

  const results = boards.map((b: any) => ({
    key: b.key,
    name: b.name,
    description: b.description,
    encrypt: b.encrypt,
    autoVanish: b.autoVanish,
    author: b.author,
    madeBy: b.madeBy,
    createdAt: b.createdAt,
    views: b.views ?? 0,
    files: (b.files || []).map((f: any) => ({ name: f.name, language: f.language })),
  }));

  return new Response(JSON.stringify({ boards: results, status: 200 }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=120, stale-while-revalidate=600' },
  });
}
