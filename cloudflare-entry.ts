import appHandler from "vinext/server/fetch-handler";
import { CodeBoardStore } from "./lib/cloudflare/CodeBoardStore";
import {
  guardApiRequest,
  isApiPath,
  isInternallyGuarded,
  markInternallyGuarded,
  stripClientGuardHeader,
} from "./utils/api-guard";
import { corsHeadersFor } from "./utils/cors";
import { flushAuthHeaders } from "./utils/supabase-server";

export { CodeBoardStore };

interface WorkerEnv { [key: string]: unknown; }

// CORS headers formerly set by vercel.json for /api/(.*) — replicated here
// because Workers does not read vercel.json. Only allowlisted origins get a
// reflected Access-Control-Allow-Origin plus Allow-Credentials: true; all
// other origins receive the ordinary non-credentialed default.
function withCors(
  response: Response,
  env: WorkerEnv,
  extra: Record<string, string> = {},
  request?: Request,
): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(corsHeadersFor(request, env))) headers.set(k, v);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: unknown): Promise<Response> {
    // Expose Worker env to legacy process.env readers.
    try {
      const g = globalThis as { process?: { env?: Record<string, unknown> } };
      if (!g.process) g.process = { env: {} };
      g.process.env = { ...g.process.env, ...env };
    } catch {}
    const handler = appHandler as unknown as
      | ((req: Request, env: unknown, ctx: unknown) => Promise<Response>)
      | { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> };

    // Never let a caller decide that its own request was already guarded.
    // Strip the legacy marker first, then carry the state out-of-band on a
    // freshly reconstructed Request (symbol + WeakSet, not a header).
    const inbound = stripClientGuardHeader(request);

    let pathname = "";
    try {
      pathname = new URL(request.url).pathname;
    } catch {}
    const isApi = isApiPath(pathname);
    if (isApi && request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }), env, {}, inbound);
    }

    let guardHeaders: Record<string, string> = {};
    let guardedRequest = inbound;
    if (isApi && !isInternallyGuarded(inbound)) {
      const guard = await guardApiRequest(inbound);
      if (guard.blocked) {
        return flushAuthHeaders(inbound, withCors(guard.blocked, env, guard.headers, inbound));
      }
      guardHeaders = guard.headers;
      // Mark the request so a Next-style middleware inside vinext does not
      // run the same gate (and double-count the rate-limit bucket).
      guardedRequest = markInternallyGuarded(inbound);
    }

    const response =
      typeof handler === "function"
        ? await handler(guardedRequest, env, ctx)
        : await handler.fetch(guardedRequest, env, ctx);
    const withHeaders = isApi ? withCors(response, env, guardHeaders, inbound) : response;
    // Supabase token refreshes from both the gate and the route handler are
    // written onto the real Response, de-duplicated by cookie name.
    return isApi
      ? flushAuthHeaders(inbound, flushAuthHeaders(guardedRequest, withHeaders))
      : withHeaders;
  },
};
