// Access the CodeBoardStore Durable Object from Workers runtime.
export async function getStore() {
  const spec = "cloudflare:workers";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import(/* webpackIgnore: true */ spec);
  const env = mod.env as { CODEBOARD_STORE: any };
  const id = env.CODEBOARD_STORE.idFromName("global");
  return env.CODEBOARD_STORE.get(id);
}
