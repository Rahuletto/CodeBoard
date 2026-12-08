import { NextRequest, NextResponse } from 'next/server';
import { guardApiRequest, GUARD_HEADER, isApiPath } from './utils/api-guard';

// The Worker entrypoint performs the same gate and marks the request; this
// middleware preserves the pre-migration Next.js behaviour for local/dev
// runs without double-counting a request that already passed the edge gate.
export async function middleware(req: NextRequest) {
  if (req.headers.get(GUARD_HEADER) === '1') return NextResponse.next();
  if (req.method === 'OPTIONS') return NextResponse.next();

  const pathname = req.nextUrl?.pathname || new URL(req.url).pathname;
  if (!isApiPath(pathname)) return NextResponse.next();

  const guard = await guardApiRequest(req as unknown as Request);
  if (guard.blocked) {
    return new NextResponse(guard.blocked.body, {
      status: guard.blocked.status,
      headers: new Headers(guard.blocked.headers),
    });
  }

  const res = NextResponse.next();
  for (const [name, value] of Object.entries(guard.headers)) res.headers.set(name, value);
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
