# Specko AI

**Inspect the long tail of Solana markets** — an AI agent grounded in [CoinGecko](https://www.coingecko.com/) data, built for the [Long Tail](https://superteam.fun/earn/hackathon/long-tail/) hackathon (**AI Agents** track).

> Market data attributed to **CoinGecko** wherever shown. Specko is not affiliated with CoinGecko.

## Built for Long Tail (from Dec 2026)

Hackathon delta (not a skin-only rebrand):

- **CoinGecko Pro / Demo** client with Solana **onchain** endpoints
- Ask-agent tools:
  - `coingecko_solana_token_info` — mint info, GT score, holders, authorities
  - `coingecko_solana_token_price` — USD price + 24h change
  - `coingecko_solana_trending_pools` — live Solana trending pools
  - `coingecko_solana_megafilter` — liquidity/volume pool screener
- Open signup for demo (no waitlist gate)
- Brand: **Specko AI** (gecko-green accent)

## How CoinGecko API is used

| Surface | Endpoints / usage |
|--------|-------------------|
| Ask agent | `/onchain/networks/solana/tokens/{mint}/info`, `/onchain/simple/networks/solana/token_price/...`, `/onchain/networks/solana/trending_pools`, `/onchain/pools/megafilter?networks=solana` |
| Market lookup | `/search`, `/coins/{id}`, `/global` |
| Charts (fallback) | contract OHLC when listed |

Auth:

- Prefer **Pro**: `COINGECKO_API_KEY` → header `x-cg-pro-api-key` against `https://pro-api.coingecko.com/api/v3`
- Fallback **Demo**: `COINGECKO_DEMO_API_KEY` → `x-cg-demo-api-key` against the public API

Keys stay on the **API server only** — never in the Next.js client bundle.

Claim hackathon Analyst access: [Long Tail Builder Kit](https://faint-thicket-5vqq.here.now/start/index.html).

## How Solana is used

- CoinGecko **Solana onchain** network (`networks=solana`) for long-tail token/pool intelligence
- Optional trading / custody path in-app (Turnkey + Jupiter) for Solana swaps when configured
- Investigate / Ask flows accept Solana mints and wallets

## Quick start

### Prerequisites

- Node.js 20+
- Docker (Postgres on `15433`, Redis on `16379` — see `docker-compose.yml`)

### Setup

```bash
# from repo root
docker compose up -d
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# set in apps/api/.env:
#   COINGECKO_API_KEY=...          # Pro Analyst (preferred)
#   DATABASE_URL=postgresql://postgres:postgres@localhost:15433/sic_ai?schema=public
#   REDIS_URL=redis://localhost:16379
#   JWT_ACCESS_SECRET=dev-access
#   JWT_REFRESH_SECRET=dev-refresh
# Leave SIC_ACCESS_CODE empty (open signup)

npm install
npm install --prefix packages/types && npm run build --prefix packages/types
npm install --prefix packages/utils && npm run build --prefix packages/utils
npm install --prefix packages/sdk && npm run build --prefix packages/sdk
npm install --prefix packages/ui && npm run build --prefix packages/ui
npm install --prefix apps/api
npm install --prefix apps/web

npm run prisma:push --prefix apps/api
npm run dev --prefix apps/api
# other terminal
npm run dev --prefix apps/web
```

- Web: http://localhost:3000  
- API: http://localhost:4000 (or the `PORT` in `apps/api/.env`)

### Demo prompts (Ask Specko)

1. `Show trending Solana pools from CoinGecko`
2. `Run a Solana megafilter for pools with at least $10k liquidity`
3. `Inspect mint <SOLANA_MINT> with CoinGecko onchain info and price`

## Screenshots

Add 2–4 GIFs/screenshots under `docs/screenshots/` before Earn submit:

1. Landing → Launch Specko  
2. Ask: trending pools grounded in CoinGecko  
3. Ask: mint inspect with GT score  
4. Megafilter results  

## Env example

See [`apps/api/.env.example`](apps/api/.env.example) and [`apps/web/.env.example`](apps/web/.env.example). **Never commit real keys.**

## License / attribution

CoinGecko data © CoinGecko — follow their [attribution guide](https://www.coingecko.com/en/api/pricing).  
Specko AI is a hackathon build for Superteam Long Tail.
