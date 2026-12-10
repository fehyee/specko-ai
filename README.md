# Specko AI

**Stop searching. Just ask.**

Specko is a research desk for people who already live in crypto and are tired of opening six tabs to answer one question. A trader, analyst, or investigator asks in plain language — which Solana pools have real liquidity, what a mint’s holder picture looks like, what a wallet has been doing — and gets a grounded answer, a chart, and a place to keep working.

The product is multi-chain (Solana, Ethereum, Base, Arbitrum, BNB, Robinhood Chain, and others). This repository is the [Long Tail — Analytics, Data & Media](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data) build: **CoinGecko Solana onchain data is what the answers are built from.**

Live app: [https://specko.vercel.app](https://specko.vercel.app)

Market figures that come from CoinGecko are attributed to CoinGecko. Specko is not affiliated with CoinGecko.

## Who it is for

Someone who will use it next week, not a demo that only makes sense on a slide:

- They see a Solana ticker move and need to know whether the pool has liquidity and volume, or just a price print.
- They have a mint or a wallet and want holders, price, and a short read of what that means.
- They want that in one place, then a chart, a token page, or a watch, without rebuilding the query in another product.

## Three-minute story

1. Open Specko and sign up (local signup is open; see [Run it locally](#run-it-locally)).
2. Ask: **Which Solana pools actually have real liquidity?** Specko calls CoinGecko’s Solana megafilter and answers with reserve, volume, and the move — not a bare ticker list.
3. Ask: **Inspect mint `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`.** You get CoinGecko onchain info (name, GT score, holders, mint and freeze authority) and the USD price with 24h change.
4. Open the token from that answer. The token page, chart, and screener stay on Specko.
5. If Solana RPC is configured, open a wallet and read balances from chain. Swaps are a separate, optional path (Jupiter) and are not required for the data story.

## What CoinGecko does here

CoinGecko is not a logo in the footer. The Ask agent calls it, and the numbers in the reply come from those responses. Keys stay on the API. They are never shipped in the Next.js bundle.

| Ask tool | CoinGecko endpoint | What the user gets |
| --- | --- | --- |
| `coingecko_solana_token_info` | `GET /onchain/networks/solana/tokens/{mint}/info` | Name, symbol, GT score, holders, mint authority, freeze authority |
| `coingecko_solana_token_price` | `GET /onchain/simple/networks/solana/token_price/{mint}` | USD price and 24h change |
| `coingecko_solana_trending_pools` | `GET /onchain/networks/solana/trending_pools` | Live Solana trending pools |
| `coingecko_solana_megafilter` | `GET /onchain/pools/megafilter?networks=solana` | Pools filtered by liquidity and 24h volume |

Charts use CoinGecko onchain OHLCV first, then listed-coin OHLC (`/coins/{id}/ohlc`) when the token is listed. Search and global market context use `/search`, `/coins/{id}`, and `/global`.

Auth, picked automatically:

- **Pro** when `COINGECKO_API_KEY` (or `COINGECKO_PRO_API_KEY`) is set. Requests go to `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key`. This is the key that reaches the onchain endpoints the Solana tools need.
- **Demo** when only `COINGECKO_DEMO_API_KEY` is set. Requests go to `https://api.coingecko.com/api/v3` with `x-cg-demo-api-key`.

Analyst access for this track: [Long Tail Builder Kit](https://faint-thicket-5vqq.here.now/start/index.html).

These tools run when the API is on the local tool engine (`ASK_ENGINE=sic`). The default `nansen` engine is a hosted research agent and does not call these CoinGecko tools. The local demo below turns the local engine on.

## How Solana is used

- **Onchain market data.** Trending pools, megafilter, mint info, and mint price are queried on CoinGecko’s Solana network (`networks=solana` / `/onchain/networks/solana/...`).
- **Mints and wallets in Ask.** A Solana mint or wallet address is a first-class target. The token page is `/app/tokens/solana/{mint}`. The wallet page is `/app/wallets/solana/{address}`.
- **Chain reads.** With `HELIUS_API_KEY`, Solana wallet balances, SPL token accounts, and mint info are read from Helius RPC. That is the onchain wallet path, separate from CoinGecko’s market data.
- **Swaps, only if you configure them.** Jupiter quotes and trigger orders (take-profit / stop-loss) run when `JUPITER_API_KEY` is set, with Turnkey for signing (`TURNKEY_*`). Leave those blank and the research desk still works.

## Product map

| Route | What it is |
| --- | --- |
| `/` | Landing |
| `/app` | Desk home |
| `/app/ask` | Specko AI chat |
| `/app/social?mode=screener` | Token screener |
| `/app/social?mode=wallets` | Wallet search |
| `/app/tokens/{chain}/{address}` | Token page |
| `/app/wallets/{chain}/{address}` | Wallet page |
| `/app/graph` | Graph maps |
| `/app/investigations` | Saved investigations |
| `/app/portfolio` | Portfolio, swap, and automation |
| `/app/alerts` | Alerts |
| `/app/watchlists` | Watchlists |

## Run it locally

A judge can run the CoinGecko Solana path with Node, Docker, a CoinGecko Pro key, and an OpenAI key. Nothing else is required for the demo prompts.

### Prerequisites

- Node.js 20 or newer
- Docker Desktop (Postgres and Redis)
- A CoinGecko **Pro** key (`COINGECKO_API_KEY`) for the onchain Solana endpoints
- An OpenAI key (`OPENAI_API_KEY`) so the local Ask agent can call those tools

### 1. Database and cache

From the repo root:

```bash
docker compose up -d
```

Postgres is published on **15433** and Redis on **16379**. Those host ports avoid ranges Windows often blocks. The database name in Compose is `sic_ai` (the connection string below uses that name).

### 2. Environment

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

PowerShell:

```powershell
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env.local
```

`apps/api/.env.example` already points `DATABASE_URL` at port **15433** and `REDIS_URL` at port **16379**. Then set these in `apps/api/.env`:

```env
COINGECKO_API_KEY=your-pro-key
OPENAI_API_KEY=your-openai-key
ASK_ENGINE=sic
JWT_ACCESS_SECRET=dev-access-secret
JWT_REFRESH_SECRET=dev-refresh-secret
SIC_ACCESS_CODE=
AUTH_DEV_LOG_OTP=true
```

Leave `SIC_ACCESS_CODE` empty so email signup is open. `AUTH_DEV_LOG_OTP=true` prints the verification code in the API terminal, so you do not need Resend or SMTP.

In `apps/web/.env.local`:

```env
NEXT_PUBLIC_API_URL=
API_PROXY_TARGET=http://localhost:4000
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_ASK_ENGINE=sic
```

An empty `NEXT_PUBLIC_API_URL` makes the browser call the Next.js app, which proxies `/api/v1/*` to `API_PROXY_TARGET`. CoinGecko and OpenAI keys stay in `apps/api/.env` only.

Optional, for the Solana wallet path: `HELIUS_API_KEY` in `apps/api/.env`. Optional, for swaps: `JUPITER_API_KEY` and the `TURNKEY_*` values. Skip both for the data demo.

### 3. Install and database schema

The repo is not a single npm workspace. Install and build the shared packages first, then the two apps:

```bash
npm install
npm install --prefix packages/types && npm run build --prefix packages/types
npm install --prefix packages/utils && npm run build --prefix packages/utils
npm install --prefix packages/sdk && npm run build --prefix packages/sdk
npm install --prefix packages/ui && npm run build --prefix packages/ui
npm install --prefix apps/api
npm install --prefix apps/web
npm run prisma:push --prefix apps/api
```

`prisma:push` creates the tables from `apps/api/prisma/schema.prisma`. It does not need a migration history.

### 4. Start

Two terminals, from the repo root:

```bash
npm run dev --prefix apps/api
```

```bash
npm run dev --prefix apps/web
```

- Web: [http://localhost:3000](http://localhost:3000)
- API: [http://localhost:4000/api/v1/health](http://localhost:4000/api/v1/health) should return success
- API docs: [http://localhost:4000/docs](http://localhost:4000/docs)

Sign up with any email. Copy the code from the API log, verify, then log in. Ask the three prompts below.

If port 3000 is already taken, start the web app with `npx next dev --port 3010` inside `apps/web`, set `NEXT_PUBLIC_SITE_URL=http://localhost:3010`, and add `http://localhost:3010` to `CORS_ORIGIN` in `apps/api/.env`.

### Demo prompts

Ask these in Specko AI chat after `ASK_ENGINE=sic` is set:

1. `Show trending Solana pools from CoinGecko`
2. `Run a Solana megafilter for pools with at least $10k liquidity`
3. `Inspect mint JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN with CoinGecko onchain info and price`

A useful answer names liquidity or volume, cites CoinGecko, and links the mint back into Specko (`/app/tokens/solana/...`), not out to another product.

## Layout

```text
apps/web     Next.js desk (port 3000)
apps/api     NestJS API (port 4000) — CoinGecko, Solana RPC, Ask tools
apps/admin   Internal admin (not required to run the demo)
packages/    Shared types, SDK, and UI
docker-compose.yml   Postgres 16 + Redis 7
```

Ask flow when `ASK_ENGINE=sic`: the browser streams a chat message to `/api/v1/ask/...`, the API calls OpenAI with the tool list, and the CoinGecko Solana tools fetch onchain data server-side. The model is instructed to say when a figure came from CoinGecko.

## Optional services

| Key | Needed for |
| --- | --- |
| `COINGECKO_API_KEY` | Solana onchain tools and charts. Required for the demo. |
| `OPENAI_API_KEY` | Local Ask agent (`ASK_ENGINE=sic`). Required for the demo. |
| `HELIUS_API_KEY` | Solana wallet balances, token accounts, mint info |
| `JUPITER_API_KEY` | Solana swaps and trigger orders |
| `TURNKEY_API_PUBLIC_KEY`, `TURNKEY_API_PRIVATE_KEY`, `TURNKEY_ORGANIZATION_ID` | Signing those swaps |
| `NANSEN_API_KEY` | Only if you leave `ASK_ENGINE=nansen` |
| `GOOGLE_CLIENT_ID` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in |
| `RESEND_API_KEY` or SMTP | Real email. Leave unset and use `AUTH_DEV_LOG_OTP=true` locally. |

Other provider keys in `apps/api/.env.example` (GMGN, DexTools, LunarCrush, Bitquery, and the rest) extend coverage. They are not required to run the CoinGecko Solana story.

## Production

The public web app is [https://specko.vercel.app](https://specko.vercel.app). It talks to the hosted API (`NEXT_PUBLIC_API_URL`). Local `ASK_ENGINE=sic` is for this repo’s CoinGecko tools. The hosted site follows that server’s engine, which is the hosted research agent, not this file’s local default.

Do not commit `apps/api/.env` or `apps/web/.env.local`.

## Attribution

CoinGecko data is © CoinGecko. Follow their [attribution guide](https://www.coingecko.com/en/api/pricing). Specko AI is a hackathon build for Superteam Long Tail.
