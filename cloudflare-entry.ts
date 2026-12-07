import appHandler from "vinext/server/fetch-handler";
import { CodeBoardStore } from "./lib/cloudflare/CodeBoardStore";

export { CodeBoardStore };

interface WorkerEnv { [key: string]: unknown; }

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
    if (typeof handler === "function") {
      return handler(request, env, ctx);
    }
    return handler.fetch(request, env, ctx);
  },
};
