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
