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
| `AUTH_DB` | D1 database (`codeboard-auth`) | better-auth sessions, users, accounts |
| `BETTER_AUTH_SECRET` | secret | better-auth signing secret |
| `BETTER_AUTH_URL` | secret | better-auth base URL |
| `GITHUB_CLIENT_ID` | secret | GitHub OAuth client id |
| `GITHUB_CLIENT_SECRET` | secret | GitHub OAuth client secret |
| `NEXT_PUBLIC_KEY` | secret | Public gateway key used by `/api/save`, `/api/fetch`, etc. |
| `ENCRPT` | secret | AES passphrase (server-only; never sent to the browser) |
| `SALT` | secret | Encryption salt |

The `NEXT_PUBLIC_*` values above are also inlined into the browser bundle at build time, so
rotating only the Worker secret does not rotate the client copy — rebuild and redeploy the
Worker after rotating any of them.

For local development, copy `.dev.vars.example` to `.dev.vars` (mode `0600`) and fill in the
values. `.dev.vars` and `.dev.vars.*` are gitignored; the example contains variable **names
only**. Set production values with `wrangler secret put <NAME>` rather than committing them.

### GitHub OAuth callback URL (required)

better-auth serves the GitHub callback at `<BETTER_AUTH_URL>/api/auth/callback/github`. The
GitHub OAuth App (`https://github.com/settings/developers`) must be registered with exactly
that URL as its **Authorization callback URL**, or GitHub rejects sign-in with
"redirect_uri is not associated with this application":

| Environment | `BETTER_AUTH_URL` | Authorization callback URL to register |
| --- | --- | --- |
| Production | `https://code.marban.lol` | `https://code.marban.lol/api/auth/callback/github` |
| Workers preview | `https://codeboard.marban.workers.dev` | `https://codeboard.marban.workers.dev/api/auth/callback/github` |
| Local dev | `http://localhost:3000` | `http://localhost:3000/api/auth/callback/github` |

GitHub OAuth Apps accept a single Authorization callback URL, so use a separate OAuth App per
origin (or update the primary app when switching origins). If `BETTER_AUTH_URL` changes, update
the callback URL to match the new origin. Paths such as `/auth/v1/callback` are wrong for this
app and will trigger the error above.

### Optional variables

| Name | Purpose |
| --- | --- |
| `CANONICAL_ORIGIN` | Override the origin printed in OG images and `map.xml` (default `https://codeboard.tech`; otherwise derived from a public request origin) |
| `ALLOWED_ORIGINS` | Comma-separated list of additional origins allowed for credentialed CORS (scheme + host only, e.g. `https://app.example.com,https://staging.example.com`). The canonical origin is always allowed; other origins get the non-credentialed default. |
| `MIGRATION_ADMIN_TOKEN` | Secret guarding the one-off `/api/admin/migrate` endpoint |

### API gate and rate limits

`/api/*` is gated at the Worker edge. `/api`, `/api/ping`, `/api/teapot` and `/api/og` stay
public; every other API path needs either the legacy `Authorization` header or a verified
better-auth session cookie. Identity on board APIs is always revalidated with the
server-side better-auth session — an unverified cookie is never trusted.

Per-path budgets are preserved from the pre-Workers middleware: `save` 20/min, `fetch`
40/min, `regen` 1/2min, `delete` 10/min (including `/api/boards/delete`), everything else
60/min. Responses carry `RateLimit-Limit` and `RateLimit-Remaining`; a 429 response also
carries `Retry-After`. The limiter is per Worker isolate (the previous Redis-backed global
limiter was removed with the Vercel stack); add a shared Durable Object or KV limiter if you
need deployment-wide counts.

The edge gate also carries its "already guarded" state out-of-band on an internal
Request object, never in `x-codeboard-api-guarded`; that inbound header is stripped, so
forging it cannot skip authentication or rate limits. CORS reflects an Origin with
`Access-Control-Allow-Credentials: true` only for the canonical origin or an origin in
`ALLOWED_ORIGINS`.
