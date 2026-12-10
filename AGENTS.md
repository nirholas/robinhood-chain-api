# AGENTS.md

Operating notes for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. Everything here is derived from the files in the tree, so trust it over guesses, and update it when the facts change.

## What this repository is

hood-api is a deployable REST and WebSocket market-data API for Robinhood Chain (chain ID 4663, native token ETH). It prices Stock Tokens against Chainlink and the DEX, tracks NOXA and Odyssey launchpads, values portfolios, and streams a real-time firehose. Free endpoints need no key; paid endpoints are metered with x402 (USDC on Base or Base Sepolia).

- npm package: `hood-api`. Chain reads come from the `hoodchain` SDK (https://github.com/nirholas/robinhood-chain-sdk), installed from the checked-in tarball `hoodchain-0.1.0.tgz`.
- Docs site (GitHub Pages, served from `docs/` on `main`): https://nirholas.github.io/robinhood-chain-api/
- License: proprietary, see `LICENSE`. Do not change it.

## Layout

- `src/app.ts`: Hono app, CORS, error and 404 handlers, OpenAPI document at `/v1/openapi.json`.
- `src/index.ts`: server entry, the `/v1/ws` WebSocket firehose, listens on `PORT`.
- `src/routes/free.ts`, `src/routes/paid.ts`: route definitions (`@hono/zod-openapi`). Paid routes also check `paymentsEnabled()`.
- `src/lib/`: `env.ts` (all configuration), `x402.ts` (prices and middleware), `errors.ts` (`{ error, hint, docs }` bodies), `cache.ts` (TTL cache), `firehose-session.ts` (HMAC session tokens).
- `src/services/`: chain, stocks, coins, launches, equities, portfolio, multipliers, firehose hub.
- `src/upstreams/`: RPC, Blockscout, DefiLlama, CoinGecko, DEX readers.
- `openapi.json` is generated (`npm run openapi`), which also writes the same file to `docs/openapi.json`. `docs/` is the static site (`index.html`, `samples.js`, `site.css`, `sitemap.xml`, `llms.txt`, `openapi.json`).
- Tests live in `test/`. Most hit real upstreams (no mocks); `test/errors.test.ts` is offline.

## Commands

| Task | Command |
|---|---|
| install | `npm install` |
| dev (port 8787) | `npm run dev` |
| typecheck | `npm run typecheck` |
| test | `npm test` |
| x402 flow test | `npm run test:x402` |
| build | `npm run build` |
| regenerate OpenAPI | `npm run openapi` |

Run the typecheck and tests before you consider a change finished. If a command fails on code you did not touch, say so in your report instead of silently skipping it.

## Conventions

- TypeScript runs in strict mode; do not loosen `tsconfig.json` to make an error go away.
- Every error response is `{ error, hint, docs }`; `docs` links must point at `https://nirholas.github.io/robinhood-chain-api/`.
- Route changes need a matching `npm run openapi` run and a README endpoint-table update.
- `.env` files are gitignored; never commit credentials. Configuration comes from environment variables read in `src/lib/env.ts`.
- Do not leave TODO comments, stub functions, placeholder data or commented-out code behind.
- Small, focused commits with a subject line that describes the change.

## Where to raise things

- Bugs and feature requests: https://github.com/nirholas/robinhood-chain-api/issues
- Questions and ideas: https://github.com/nirholas/robinhood-chain-api/discussions
- Security issues: report privately at https://github.com/nirholas/robinhood-chain-api/security/advisories/new, never in a public issue.
