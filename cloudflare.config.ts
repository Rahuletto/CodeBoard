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
      NEXT_PUBLIC_SUPABASE_URL: bindings.secret(),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: bindings.secret(),
      NEXT_PUBLIC_KEY: bindings.secret(),
      NEXT_PUBLIC_ENCRPT: bindings.secret(),
      SALT: bindings.secret(),
    },
  }),
});
