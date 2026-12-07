import appHandler from "vinext/server/fetch-handler";
import { CodeBoardStore } from "./lib/cloudflare/CodeBoardStore";

export { CodeBoardStore };

interface WorkerEnv { [key: string]: unknown; }

// CORS headers formerly set by vercel.json for /api/(.*) — replicated here
// because Workers does not read vercel.json.
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS,PATCH,DELETE,POST,PUT",
  "Access-Control-Allow-Headers":
    "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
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
      g.process.env = { ...(g.process.env || {}), ...env };
    } catch {}
    const handler = appHandler as unknown as
      | ((req: Request, env: unknown, ctx: unknown) => Promise<Response>)
      | { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> };

    let pathname = "";
    try {
      pathname = new URL(request.url).pathname;
    } catch {}
    const isApi = pathname.startsWith("/api/");
    if (isApi && request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    const response =
      typeof handler === "function"
        ? await handler(request, env, ctx)
        : await handler.fetch(request, env, ctx);
    return isApi ? withCors(response) : response;
  },
};
