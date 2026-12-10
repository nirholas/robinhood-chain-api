# hood-api: market-data API for Robinhood Chain

<!-- three.ws:badges -->
[![GitHub stars](https://img.shields.io/github/stars/nirholas/robinhood-chain-api?style=flat&logo=github)](https://github.com/nirholas/robinhood-chain-api/stargazers) [![Last commit](https://img.shields.io/github/last-commit/nirholas/robinhood-chain-api?style=flat)](https://github.com/nirholas/robinhood-chain-api/commits) [![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat)](https://github.com/nirholas/robinhood-chain-api/pulls) [![AI agent friendly](https://img.shields.io/badge/AI%20agents-AGENTS.md%20%2B%20llms.txt-6d5dfc?style=flat)](https://github.com/nirholas/robinhood-chain-api/blob/HEAD/AGENTS.md)
<!-- /three.ws:badges -->


**hood-api is a deployable REST and WebSocket market-data API for [Robinhood Chain](https://docs.robinhood.com/chain/) (chain ID 4663) that prices Stock Tokens against Chainlink and the DEX, tracks memecoin launchpads, values portfolios, and streams a real-time firehose, with free endpoints and x402 micropayments for the deep ones.**

Stock Tokens are priced against Chainlink *and* the DEX, with the real premium or discount
between them. Launchpad tracking covers NOXA and The Odyssey. Portfolio valuation is
multiplier-correct (ERC-8056 `uiMultiplier`). `/v1/equities` compares the same ticker across
Robinhood Chain, xStocks, and Ondo Global Markets. Free endpoints need no key; the paid
ones are metered with [x402](#paying-with-x402), with no accounts and no subscriptions.

Docs: **https://nirholas.github.io/robinhood-chain-api/** · OpenAPI 3.1: [`openapi.json`](./openapi.json)

## Why this exists

Robinhood Chain Stock Tokens carry a `uiMultiplier()` that changes what a balance is worth
when a corporate action lands, and a Chainlink price that can differ from the DEX price. This
API does that valuation work once and serves it as plain JSON, built on
[`hoodchain`](https://github.com/nirholas/robinhood-chain-sdk). Every response carries
`asOf` and `source`, so you can see which upstreams answered.

## Endpoints

All responses are JSON, versioned under `/v1`, and carry `asOf` (read timestamp) +
`source` (which upstreams answered). Errors are always `{ error, hint, docs }`, never a
bare 500.

### Free (no key)

| Endpoint | Query params | What it returns |
| --- | --- | --- |
| `GET /v1/health` | none | Liveness + RPC reachability, chain ID, block height, whether payments are enabled |
| `GET /v1/chain` | none | Block height, gas (current/slow/average/fast gwei), TVL (DefiLlama), ETH price, market cap, tx counts |
| `GET /v1/stocks` | none | All 95 Stock Tokens: Chainlink price, DEX price, premium/discount, `uiMultiplier`, liquidity, pool |
| `GET /v1/stocks/{symbol}` | `interval`: `5m`\|`15m`\|`1h`\|`4h`\|`1d` | One token in depth: Chainlink round data, DEX stats + 24h volume, OHLCV candles, holders, links |
| `GET /v1/coins` | `limit`: 1-60 | Memecoins: launchpad state (bonding/graduated), price, liquidity, holders, age |
| `GET /v1/coins/{address}` | none | Coin detail: launch info, graduation status, DEX stats, holder/transfer counts |
| `GET /v1/launches` | `launchpad`: `noxa`\|`odyssey` · `lookback`: `15m`\|`1h`\|`6h`\|`24h` · `limit`: 1-200 | Recent + live launchpad activity (NOXA, The Odyssey) |

### Paid (metered via x402, USDC on Base or Base Sepolia)

| Endpoint | Query params | Price | What it returns |
| --- | --- | --- | --- |
| `GET /v1/portfolio/{address}` | none | $0.002 | Multiplier-correct portfolio: per-position balance, share-equivalent, USD value, explicit valuation basis |
| `GET /v1/stocks/{symbol}/history` | `interval`, `lookback`: `1h`\|`6h`\|`24h`\|`7d`\|`30d` | $0.005 | Deep OHLCV reconstructed from swap logs, up to 30 days |
| `GET /v1/equities` | `limit`: 1-30 | $0.01 | Cross-venue spread table: Robinhood Chain vs xStocks vs Ondo, cheapest venue + spread in bps |
| `GET /v1/equities/{symbol}` | none | $0.01 | Cross-venue price for one ticker, same three legs |
| `GET /v1/firehose` → `wss /v1/ws` | none | $0.01/session | Mints a ~10-minute session token, then streams `firehose`/`launches`/`trades`/`ticks` over `/v1/ws` with that token |

Full reference with request/response schemas: [`openapi.json`](./openapi.json), rendered at
[the docs site](https://nirholas.github.io/robinhood-chain-api/#endpoints).

## Quickstart

Run it locally (the free endpoints need no configuration):

```bash
npm install
npm run dev                          # http://localhost:8787
curl http://localhost:8787/v1/stocks/TSLA
```

Against your own deployment (`your-hood-api.example.com` below stands for the URL you deploy to):

```bash
curl https://your-hood-api.example.com/v1/stocks
curl https://your-hood-api.example.com/v1/stocks/TSLA
```

### Paying with x402

Paid endpoints return HTTP 402 with a signed payment challenge when called without payment:

```bash
curl https://your-hood-api.example.com/v1/portfolio/0xYourAddress
# HTTP 402
# { "accepts": [ { "scheme": "exact", "network": "base-sepolia", "payTo": "0x...",
#     "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e", "maxAmountRequired": "2000", ... } ] }
```

Pay it with [`x402-fetch`](https://www.npmjs.com/package/x402-fetch):

```ts
import { createSigner } from 'x402/types'
import { wrapFetchWithPayment } from 'x402-fetch'

const signer = await createSigner('base-sepolia', process.env.PRIVATE_KEY)
const fetchWithPay = wrapFetchWithPayment(fetch, signer)

const res = await fetchWithPay('https://your-hood-api.example.com/v1/portfolio/0xYourAddress')
console.log((await res.json()).totalUsd)
```

### Real-time firehose

`GET /v1/firehose` is the only paid step; it mints a short-lived signed session token. Open the
WebSocket with that token and stream with no per-message billing. The token is valid for ~10
minutes and is checked when the socket opens (`src/index.ts`, `src/lib/firehose-session.ts`), so
connect within that window. This keeps the paywall on the cheap HTTP call:

```bash
# 1. Pay once for a session token (x402, $0.01)
curl -H "X-PAYMENT: <payment-header>" https://your-hood-api.example.com/v1/firehose
# { "sessionToken": "…", "expiresAt": "…", "wsUrl": "wss://{host}/v1/ws?token=…",
#   "channels": ["firehose", "launches", "trades", "ticks"] }
```

```js
// 2. Connect and subscribe to any subset of channels via ?channels=
const ws = new WebSocket('wss://your-hood-api.example.com/v1/ws?token=SESSION_TOKEN&channels=launches,ticks')
ws.onmessage = (evt) => console.log(JSON.parse(evt.data))
// { "channel": "launches", "data": { "launchpad": "noxa", "token": "0x...", ... }, "at": "..." }
```

| Channel | Content |
| --- | --- |
| `firehose` | Raw sequencer transactions, ~100-300ms pre-confirmation |
| `launches` | New NOXA / Odyssey token launches (confirmed log watch) |
| `trades` | Odyssey bonding-curve buys/sells |
| `ticks` | Chainlink Stock Token price changes, polled every 15s and emitted only on change |

One shared upstream subscription per channel fans out to every connected socket, N paying
clients never cost N sequencer connections or N RPC watchers, and an idle deployment makes zero
background calls (upstreams start on the first subscriber, stop when the last disconnects).

## Architecture

- **Runtime:** Node `^22.20.0 || >=24.5.0` (the `engines` range), [Hono](https://hono.dev) + [`@hono/zod-openapi`](https://github.com/honojs/middleware/tree/main/packages/zod-openapi)
  for typed routes and a generated OpenAPI 3.1 doc, [`@hono/node-ws`](https://github.com/honojs/middleware/tree/main/packages/node-ws)
  for the firehose WebSocket.
- **Chain reads:** [`hoodchain`](https://github.com/nirholas/robinhood-chain-sdk) (the
  Wave-1 SDK), Chainlink quotes, Uniswap v3 DEX quotes/pools, the Stock Token registry,
  launchpad log scans, the sequencer firehose. RPC fails over public → Alchemy when
  `ALCHEMY_KEY` is set.
- **Off-chain data:** Blockscout (holders, gas, chain stats), DefiLlama (TVL), CoinGecko
  (xStocks + Ondo Global Markets prices for `/v1/equities`, GeckoTerminal has not indexed
  chain 4663 yet, so DEX stats are read directly on-chain instead).
- **Payments:** [`x402-hono`](https://www.npmjs.com/package/x402-hono) middleware gates paid
  routes against the real x402 facilitator (`x402.org/facilitator` for Base Sepolia testnet,
  or the CDP facilitator for Base mainnet USDC). Route handlers themselves return a clean
  503 `payments_not_configured` when no `X402_PAY_TO` is set, so the free tier always works
  even with payments disabled.
- **Cache:** in-process TTL cache with single-flight de-duplication (`src/lib/cache.ts`),
  tuned per resource to each upstream's real update cadence (Chainlink feeds vs. DefiLlama's
  daily TVL series vs. Blockscout holder counts).
- **Firehose:** one shared upstream subscription per channel (`firehose`, `launches`,
  `trades`, `ticks`), fanned out to every connected socket, N paying clients never cost N
  sequencer connections. Upstreams start lazily on the first subscriber and stop when the
  last disconnects.

## Local development

```bash
npm install
cp .env.example .env   # every var has a sane default, the free tier needs none
npm run dev            # tsx watch, :8787
```

**`hoodchain` comes from a checked-in tarball.** `package.json` pins it to
`hoodchain-0.1.0.tgz` (`"hoodchain": "file:hoodchain-0.1.0.tgz"`), not a version range, so
`npm install` resolves it straight from that file. If you're iterating on the SDK alongside this API, rebuild and repack it, then
reinstall here:

```bash
cd ../robinhood-chain-sdk   # or wherever the sibling SDK checkout lives
npm run build && npm pack   # produces hoodchain-0.1.0.tgz
cp hoodchain-0.1.0.tgz ../robinhood-chain-api/
cd ../robinhood-chain-api && npm install
```

```bash
npm test              # vitest, real upstream integration tests, no mocks/fixtures
npm run test:x402      # the 402 → pay → 200 flow against the real base-sepolia facilitator
npm run build          # tsc -> dist/
npm run openapi        # regenerate openapi.json from the live route definitions
npm run capture-samples  # regenerate docs/samples.js from a running instance
```

## Testing

`npm test` hits a real, in-process instance of this server, real RPC calls, real
Blockscout/DefiLlama/CoinGecko requests, zero mocks or recorded fixtures. Assertions check
shapes and invariants (types, known addresses, provenance fields) since live values change
between runs.

`npm run test:x402` proves the actual payment flow: it starts a real HTTP server, hits a
paid route unpaid (asserts the genuine 402 challenge shape from the live facilitator), and
if `X402_TEST_PRIVATE_KEY` is set to a funded Base Sepolia key, completes a real
settlement end to end. Funding that key requires Circle's faucet
(`faucet.circle.com`), which gates behind a browser + reCAPTCHA with no scriptable path; the
test explains this and skips cleanly when the key is absent rather than failing or faking
success.

## Deploy

### Google Cloud Run (preferred)

```bash
gcloud run deploy hood-api \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars PUBLIC_BASE_URL=https://hood-api-xxxx.run.app,X402_NETWORK=base-sepolia \
  --set-env-vars X402_PAY_TO=0xYourReceivingAddress
```

Or build + push the image directly with the checked-in `Dockerfile` (distroless, PORT-aware,
reads `PORT` via `env.ts`, defaults to 8080 for Cloud Run):

```bash
docker build -t gcr.io/YOUR_PROJECT/hood-api .
docker push gcr.io/YOUR_PROJECT/hood-api
gcloud run deploy hood-api --image gcr.io/YOUR_PROJECT/hood-api --region us-central1 --allow-unauthenticated
```

**Tarball note:** `hoodchain-0.1.0.tgz` is checked into this repo and `package.json`
already points its `hoodchain` dependency at that file, so `docker build` / `gcloud run
deploy --source .` work as-is with no extra step. If you bump the SDK, repack it (`npm run
build && npm pack` in the sibling `robinhood-chain-sdk` checkout), overwrite
`hoodchain-0.1.0.tgz` here, and commit both the new tarball and the regenerated
`package-lock.json` before deploying.

### Vercel (alternative)

Not the preferred target for this service (long-lived WebSocket connections and background
firehose subscriptions don't fit Vercel's serverless function model as cleanly as Cloud
Run's always-on containers), but the free + paid HTTP routes work fine as serverless
functions if you need it:

```bash
npm i -g vercel
vercel --prod
```

Set the same environment variables as above via `vercel env add`. The `/v1/ws` WebSocket
route will not function under Vercel's serverless runtime, deploy to Cloud Run (or any
long-running Node host) if you need the firehose.

## Environment variables

Copy [`.env.example`](./.env.example) to `.env`. Every variable has a working default; the free
tier runs with none of them set.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | HTTP/WS listen port (Cloud Run and most PaaS inject `PORT` automatically). |
| `PUBLIC_BASE_URL` | `http://localhost:{PORT}` | Base URL advertised in the OpenAPI `servers` block and the docs console. |
| `ALCHEMY_KEY` | none | RPC reads fail over from the public RPC to Alchemy when set. |
| `HOOD_RPC_URL` | none | Fully custom mainnet RPC URL; overrides both the public RPC and Alchemy. |
| `COINGECKO_API_KEY` | none | CoinGecko Pro/Demo key, raises rate limits for `/v1/equities`. |
| `X402_PAY_TO` | none | **Required to enable paid endpoints**, the `0x…` payout address. Unset → paid routes return `503 payments_not_configured`. |
| `X402_NETWORK` | `base-sepolia` | Settlement network: `base` (mainnet USDC) or `base-sepolia` (testnet USDC). |
| `X402_FACILITATOR_URL` | `https://x402.org/facilitator` | Facilitator used for `base-sepolia`; ignored for `base` once CDP credentials are set. |
| `CDP_API_KEY_ID` / `CDP_API_KEY_SECRET` | none | Coinbase Developer Platform facilitator credentials, used automatically when `X402_NETWORK=base` for real Base-mainnet USDC settlement. |
| `FIREHOSE_SESSION_SECRET` | random per process | HMAC secret signing metered firehose session tokens; set a stable value across a multi-instance fleet. |
| `X402_TEST_PRIVATE_KEY` | none | **Test only** (`test/x402.test.ts`), a base-sepolia-funded key that proves the real 402 → pay → 200 flow. Never set in production. |

## FAQ

### What is hood-api?

A Hono (Node) server that exposes Robinhood Chain (chain ID 4663) market data as JSON under `/v1`, plus a WebSocket firehose at `/v1/ws`. Its OpenAPI 3.1 document is served at `/v1/openapi.json` and checked in as [`openapi.json`](./openapi.json).

### Is there a hosted instance I can call?

This repository does not name one. You run your own: `npm run dev` locally, or deploy the `Dockerfile` to Cloud Run (see [Deploy](#deploy)). The URLs in the examples (`your-hood-api.example.com`) stand for your deployment.

### Which endpoints are free and which are paid?

Free: `/v1/health`, `/v1/chain`, `/v1/stocks`, `/v1/stocks/{symbol}`, `/v1/coins`, `/v1/coins/{address}`, `/v1/launches`. Paid via x402: `/v1/portfolio/{address}` ($0.002), `/v1/stocks/{symbol}/history` ($0.005), `/v1/equities` and `/v1/equities/{symbol}` ($0.01), and `/v1/firehose` ($0.01). Prices live in `src/lib/x402.ts`.

### How does payment work, and on which network?

Paid routes answer HTTP 402 with an x402 challenge. A client such as `x402-fetch` pays in USDC and retries. The deployment picks the network with `X402_NETWORK`: `base-sepolia` (default, public `x402.org` facilitator) or `base` (needs `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET` for the Coinbase facilitator). Robinhood Chain itself is only read, never paid on.

### What happens if I call a paid endpoint and the server has no payout address?

The route returns `503` with `error: "payments_not_configured"`. Payments are on only when `X402_PAY_TO` is set. Free routes keep working either way.

### How does the firehose work?

Pay `GET /v1/firehose` once to get a signed session token (HMAC-SHA256, valid about 10 minutes, checked when the socket opens). Then open `wss://<host>/v1/ws?token=<token>`, optionally with `&channels=firehose,launches,trades,ticks` to subscribe to a subset. An invalid or expired token gets a `session_invalid` message and close code 4401. Set `FIREHOSE_SESSION_SECRET` to a stable value if you run more than one instance, otherwise each process signs with its own random secret.

### How many Stock Tokens does it cover?

`/v1/stocks` lists every token in the `hoodchain` Stock Token registry (95 with the bundled `hoodchain` 0.1.0 tarball). Each entry carries the Chainlink price, the DEX price, the premium or discount between them, and the `uiMultiplier`.

### What does an error look like?

Always `{ "error": "<code>", "hint": "<what to do>", "docs": "<link>" }`, for example `unknown_symbol` (404) for a symbol that is not a Stock Token. Upstream failures return 502 `upstream_unavailable`.

### Which environment variables do I need?

None for the free tier. Optional: `ALCHEMY_KEY` or `HOOD_RPC_URL` for RPC, `COINGECKO_API_KEY` for `/v1/equities`, `X402_PAY_TO` to enable payments. The full table is under [Environment variables](#environment-variables).

### Can I use it from a browser?

Yes. CORS allows any origin for `GET` and `OPTIONS` (`src/app.ts`).

## Legal

Stock Tokens are tokenized debt securities (issuer: Robinhood Assets (Jersey) Ltd) and may
not be offered, sold, or delivered to US persons (additional limits: Canada, UK,
Switzerland). This API only **displays** Stock Token data, that's unrestricted. It never
executes a swap, transfer, or acquisition of any kind.

## License

All rights reserved. See [LICENSE](LICENSE).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/robinhood-chain-api&type=Date)](https://www.star-history.com/#nirholas/robinhood-chain-api&Date)

<!-- three.ws:growth -->
## Support the project

If robinhood-chain-api saves you time, **[star it on GitHub](https://github.com/nirholas/robinhood-chain-api)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=robinhood-chain-api%3A%20Hosted%20market-data%20API%20for%20Robinhood%20Chain%3A%20Stock%20Tokens%20with%20Chainlink%20%2B%20DEX%20premium%2Fdiscount&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-api) · [Share on Bluesky](https://bsky.app/intent/compose?text=robinhood-chain-api%3A%20Hosted%20market-data%20API%20for%20Robinhood%20Chain%3A%20Stock%20Tokens%20with%20Chainlink%20%2B%20DEX%20premium%2Fdiscount%20https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-api) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-api) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-api&t=robinhood-chain-api%3A%20Hosted%20market-data%20API%20for%20Robinhood%20Chain%3A%20Stock%20Tokens%20with%20Chainlink%20%2B%20DEX%20premium%2Fdiscount) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-api&title=robinhood-chain-api%3A%20Hosted%20market-data%20API%20for%20Robinhood%20Chain%3A%20Stock%20Tokens%20with%20Chainlink%20%2B%20DEX%20premium%2Fdiscount)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/robinhood-chain-api` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/robinhood-chain-api/issues) or [start a discussion](https://github.com/nirholas/robinhood-chain-api/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/robinhood-chain-api)](https://github.com/nirholas/robinhood-chain-api/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
