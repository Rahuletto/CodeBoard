// Canonical origin used in OG images and the sitemap. The old Workers
// migration hardcoded `codeboard.marban.workers.dev`; the canonical public
// origin is codeboard.tech. Operators may override with CANONICAL_ORIGIN, or
// the request origin is used when it is a real public host.
const DEFAULT_ORIGIN = 'https://codeboard.tech';

export function canonicalOrigin(request?: Request | string): string {
  const configured = process.env.CANONICAL_ORIGIN || process.env.NEXT_PUBLIC_CANONICAL_ORIGIN;
  if (configured) return String(configured).replace(/\/+$/, '');

  if (request) {
    try {
      const url = new URL(typeof request === 'string' ? request : request.url);
      const host = url.hostname.toLowerCase();
      const isPreview =
        host === 'localhost' ||
        host.startsWith('127.') ||
        host.endsWith('.workers.dev');
      if (!isPreview) return url.origin;
    } catch {}
  }
  return DEFAULT_ORIGIN;
}
