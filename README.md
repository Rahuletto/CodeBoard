# CodeBoard

(Rebranded from SimplyBin)

## The ~~future~~ present of code sharing.

CodeBoard is a community-driven code sharing platform built by developers, for developers.
With beautiful syntax highlighting and integrated with Prettier.

> Released v2 with refreshing UI, API access, Accounts OAuth, Optimizations and more !

# Why CodeBoard ?

- Supports 120+ Languages!
- Prettier Formatting support
- AutoVanish (made-up name) feature
- Encryption on the line (First in segment)
- Embed your board (bin in our words) to your website
- 100% Open Source !
- No Brainwashing with ads
- Support for Mobile devices !

### Not just a simple sourcebin. Its a full on code editor

We don't have facility to run the code ;(

# Want to Contribute ?

We would love you to contribute to such a young project. We don't have any contribution guides in the moment. But we will have one in the near future.

Now, If you know what you are doing, YES ! You can contribute and support our work with Pull Requests. Thank you in advance !

## Linting and formatting

This repo uses [Oxlint](https://oxc.rs/docs/guide/usage/linter.html) and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter.html).

- `bun run lint` — run Oxlint
- `bun run lint:fix` — run Oxlint with autofixes
- `bun run format` — format with Oxfmt
- `bun run format:check` — check formatting without writing files

Oxfmt's settings in `.oxfmtrc.json` mirror the existing Prettier config (80-column width,
single quotes, semicolons). The Prettier config is kept because the app itself uses Prettier
at runtime.

## Cloudflare Workers deployment

The Workers build is produced by `bun run build:vinext` (`vite build`) and served by
`cloudflare-entry.ts`. The Worker is named `codeboard`; `cloudflare.config.ts` declares:

| Binding | Kind | Purpose |
| --- | --- | --- |
| `ASSETS` | assets | Static output of the Vite build |
| `IMAGES` | images | OG/image transforms |
| `CODEBOARD_STORE` | Durable Object (`CodeBoardStore`, SQLite storage) | Boards and users |
| `NEXT_PUBLIC_SUPABASE_URL` | secret | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | secret | Supabase anon key |
| `NEXT_PUBLIC_KEY` | secret | Public gateway key used by `/api/save`, `/api/fetch`, etc. |
| `ENCRPT` | secret | AES passphrase (server-only; never sent to the browser) |
| `SALT` | secret | Encryption salt |

The `NEXT_PUBLIC_*` values above are also inlined into the browser bundle at build time, so
rotating only the Worker secret does not rotate the client copy — rebuild and redeploy the
Worker after rotating any of them.

For local development, copy `.dev.vars.example` to `.dev.vars` (mode `0600`) and fill in the
values. `.dev.vars` and `.dev.vars.*` are gitignored; the example contains variable **names
only**. Set production values with `wrangler secret put <NAME>` rather than committing them.

### Optional variables

| Name | Purpose |
| --- | --- |
| `CANONICAL_ORIGIN` | Override the origin printed in OG images and `map.xml` (default `https://codeboard.tech`; otherwise derived from a public request origin) |
| `ALLOWED_ORIGINS` | Comma-separated list of additional origins allowed for credentialed CORS (scheme + host only, e.g. `https://app.example.com,https://staging.example.com`). The canonical origin is always allowed; other origins get the non-credentialed default. |
| `MIGRATION_ADMIN_TOKEN` | Secret guarding the one-off `/api/admin/migrate` endpoint |
| `SUPABASE_URL` | Used only by `scripts/migrate-supabase-to-do.ts` |
| `SUPABASE_SERVICE_ROLE_KEY` | Used only by the migration script; never expose to the client |
| `WORKER_URL` | Target Worker base URL used by the migration script |

### API gate and rate limits

`/api/*` is gated at the Worker edge. `/api`, `/api/ping`, `/api/teapot` and `/api/og` stay
public; every other API path needs either the legacy `Authorization` header or a verified
Supabase session cookie. Identity on board APIs is always revalidated with
`supabase.auth.getUser()` — an unverified cookie (`getSession()`) is never trusted.

Per-path budgets are preserved from the pre-Workers middleware: `save` 20/min, `fetch`
40/min, `regen` 1/2min, `delete` 10/min (including `/api/boards/delete`), everything else
60/min. Responses carry `RateLimit-Limit` and `RateLimit-Remaining`; a 429 response also
carries `Retry-After`. The limiter is per Worker isolate (the previous Redis-backed global
limiter was removed with the Vercel stack); add a shared Durable Object or KV limiter if you
need deployment-wide counts.

### Supabase -> Durable Object migration

The Workers app reads boards and users from the `CODEBOARD_STORE` Durable Object. To move
existing Supabase rows:

1. Back up the Supabase `Users` and `Boards` tables.
2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WORKER_URL` and
   `MIGRATION_ADMIN_TOKEN` in the local environment (names only in this repo).
3. Run `bun scripts/migrate-supabase-to-do.ts` against a staging Worker first.
4. Check `GET /api/admin/migrate` with the same `Authorization` token to see DO row counts.
5. Only after verification, repeat against production. The script is never run by the
   build, tests or deploy.

The import is idempotent: existing rows are updated in place and new rows inserted. The
Durable Object also rebuilds its FTS index for imported boards. Do not run the migration
script as part of CI.

#### Ownership mapping for legacy `provider_id` rows

Pre-Workers code stored `author`/`madeBy` (and `Users.id`) from
`user_metadata.provider_id`, which is user-editable. New boards and user rows use the
immutable Supabase auth UUID (`user.id`) as their owner id. Legacy rows remain readable
and editable by their real owner: the server builds its ownership allowlist from
`user.identities` (Supabase-attested provider ids) plus `user.id`, and never from
`user_metadata`. No row rewrite is required for a user whose provider id is present in
`user.identities`. If a legacy row's `author`/`madeBy` or `Users.id` cannot be matched to
a verified identity, remap that row manually in the Durable Object before the user relies
on it; otherwise it will not be listed or editable. A caller who edits their own
`user_metadata.provider_id` gains no access to another user's key or boards.

The edge gate also carries its "already guarded" state out-of-band on an internal
Request object, never in `x-codeboard-api-guarded`; that inbound header is stripped, so
forging it cannot skip authentication or rate limits. CORS reflects an Origin with
`Access-Control-Allow-Credentials: true` only for the canonical origin or an origin in
`ALLOWED_ORIGINS`.
