// better-auth instance backed by Cloudflare D1.
//
// Lazy-initialized on first use inside a request: Worker bindings/secrets are
// copied into process.env by cloudflare-entry.ts per request, so reading them
// at module scope would capture stale/empty values. Never import
// cloudflare:workers here so the local build still works.
import { betterAuth } from 'better-auth';

let authInstance: any = null;

export function getAuth() {
  if (authInstance) return authInstance;

  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  const db = process.env.AUTH_DB as any;

  if (!secret) throw new Error('BETTER_AUTH_SECRET is not configured');
  if (!baseURL) throw new Error('BETTER_AUTH_URL is not configured');
  if (!db) throw new Error('AUTH_DB binding is not configured');

  const githubClientId = process.env.GITHUB_CLIENT_ID;
  const githubClientSecret = process.env.GITHUB_CLIENT_SECRET;

  authInstance = betterAuth({
    database: db,
    secret,
    baseURL,
    trustedOrigins: [
      'https://code.marban.lol',
      'https://codeboard.marban.workers.dev',
      'http://localhost:3000',
    ],
    socialProviders:
      githubClientId && githubClientSecret
        ? { github: { clientId: githubClientId, clientSecret: githubClientSecret } }
        : {},
  });

  return authInstance;
}

export type AuthInstance = ReturnType<typeof getAuth>;
