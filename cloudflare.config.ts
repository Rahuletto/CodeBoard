import {
  bindings,
  defineConfig,
  defineWorker,
  exports as cfExports,
} from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "codeboard",
    entrypoint: "./cloudflare-entry.ts",
    compatibilityDate: "2026-12-07",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    exports: {
      CodeBoardStore: cfExports.durableObject({ storage: "sqlite" }),
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      CODEBOARD_STORE: bindings.durableObject({
        worker: "codeboard",
        exportName: "CodeBoardStore",
      }),
      AUTH_DB: bindings.d1({
        name: 'codeboard-auth',
        id: '5905f497-0987-49db-9ece-cc7c2160a519',
      }),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
      GITHUB_CLIENT_ID: bindings.secret(),
      GITHUB_CLIENT_SECRET: bindings.secret(),
      NEXT_PUBLIC_KEY: bindings.secret(),
      NEXT_PUBLIC_ENCRPT: bindings.secret(),
      SALT: bindings.secret(),
    },
  }),
});
