import appHandler from "vinext/server/fetch-handler";
import { CodeBoardStore } from "./lib/cloudflare/CodeBoardStore";
import { guardApiRequest, GUARD_HEADER, isApiPath } from "./utils/api-guard";
import { flushAuthHeaders } from "./utils/supabase-server";

export { CodeBoardStore };

interface WorkerEnv { [key: string]: unknown; }

// CORS headers formerly set by vercel.json for /api/(.*) — replicated here
// because Workers does not read vercel.json. Echo the request Origin when it
// is present: `*` together with Allow-Credentials:true is rejected by browsers.
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET,OPTIONS,PATCH,DELETE,POST,PUT",
  "Access-Control-Allow-Headers":
    "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization",
};

function withCors(response: Response, extra: Record<string, string> = {}, request?: Request): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  const origin = request?.headers.get("origin") || "*";
  headers.set("Access-Control-Allow-Origin", origin);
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

    let pathname = "";
    try {
      pathname = new URL(request.url).pathname;
    } catch {}
    const isApi = isApiPath(pathname);
    if (isApi && request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }), {}, request);
    }

    let guardHeaders: Record<string, string> = {};
    let guardedRequest = request;
    if (isApi && request.headers.get(GUARD_HEADER) !== "1") {
      const guard = await guardApiRequest(request);
      if (guard.blocked) {
        return flushAuthHeaders(request, withCors(guard.blocked, guard.headers, request));
      }
      guardHeaders = guard.headers;
      // Mark the request so a Next-style middleware inside vinext does not
      // run the same gate (and double-count the rate-limit bucket).
      const headers = new Headers(request.headers);
      headers.set(GUARD_HEADER, "1");
      guardedRequest = new Request(request, { headers });
    }

    const response =
      typeof handler === "function"
        ? await handler(guardedRequest, env, ctx)
        : await handler.fetch(guardedRequest, env, ctx);
    const withHeaders = isApi ? withCors(response, guardHeaders, request) : response;
    // Supabase token refreshes from both the gate and the route handler are
    // written onto the real Response, de-duplicated by cookie name.
    return isApi
      ? flushAuthHeaders(request, flushAuthHeaders(guardedRequest, withHeaders))
      : withHeaders;
  },
};
