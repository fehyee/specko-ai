# Specko AI Capabilities Guide

How to explore what SIC can do today — especially **Ask Specko** (`/app/ask`), powered by Nansen as the intelligence layer plus GoPlus, Helius, CoinGecko, and name resolution for gaps Nansen does not own.

> **Where to chat:** Prefer **Ask Specko** for open Q&A. Use **Investigate** when you want a full case file, evidence collection, and structured reports.

---

## Product surfaces

| Surface | What it’s for | Example |
| --- | --- | --- |
| **Ask Specko** | Free-form analyst chat with live tools + thread memory | “What is Smart Money buying today?” |
| **Investigate** | Case-based investigations; follow-ups can use the same tool agent when appropriate | Deep dive on a wallet/token with saved evidence |
| **SIC Screener** | Live token screener + `/tokens/[chain]/[address]` hubs | Screen SM activity → open token profile |
| **Wallets** | Search + watched/recent + `/wallets/[chain]/[address]` hubs | ENS/address → balances, PnL, counterparties |
| **Dashboard** | Market overview + Smart Money board (same Nansen holdings feed as Ask) | Visual SM accumulation board |
| **Watchlists / Settings** | Saved targets and account prefs | Track tokens/wallets over time |

---

## How Ask Specko works

1. You ask in natural language.
2. The agent calls tools (Nansen catalog + native SIC tools) when it needs live facts.
3. Thread memory remembers the active **token**, **wallet**, or **tx** so follow-ups like “this token” / “this wallet” work.
4. Answers are evidence-first: if a tool fails (e.g. Nansen 403 / credits), SIC should say so — not invent tables.

**Tip:** Name the chain when it matters (`ethereum`, `solana`, `base`, …). Resolve tickers first if the address is unknown.

---

## Thread memory (follow-ups)

After a successful resolve or Nansen call, Ask may store:

| Memory | Set by | Follow-up language |
| --- | --- | --- |
| `activeToken` | Resolve token, holders, flows, token tools | “Top holders of **this token**” |
| `activeWallet` | Resolve wallet, address/profiler tools | “Counterparties of **this wallet**” |
| `activeTx` | Resolve transaction | “What happened in **this tx**?” |

### Example flow

```
1. Resolve PEPE on ethereum
2. Top 10 holders with labels
3. Who bought this token in the last day?
4. Smart Money / whale / exchange flow snapshot for this token
5. Is this token a honeypot?
```

---

## Native SIC tools (gaps Nansen does not own)

| Capability | Tool | Use when |
| --- | --- | --- |
| Name / ticker / ENS → entity | `resolve_target` | Ambiguous names before on-chain calls |
| Solana SOL + SPL account count | `solana_wallet_overview` | Raw Solana balances (Helius) |
| Honeypot / tax / mint flags | `token_security` | Scam / GoPlus token scan |
| Malicious address flags | `address_security` | GoPlus wallet/contract risk |
| Coin market snapshot | `coin_market_lookup` | Price/mcap via CoinGecko |
| Top holders + failover | `token_top_holders` | Holders with Bitquery/Ethplorer backup |
| Holder concentration / mean holding | `sic_holder_analysis` | Mean holding, top X%, mean buy sample |
| Windowed buy/sell/volume stats | `sic_token_window_stats` | Average buy/sell, % buy vs sell, custom windows |

### Example prompts

- `Resolve PEPE on ethereum`
- `What is vitalik.eth?`
- `SOL balance and token account count for <solana_wallet>`
- `Is 0x6982…1933 on ethereum a honeypot? Check taxes and mintability.`
- `Any GoPlus malicious flags on this wallet?`
- `CoinGecko market snapshot for bitcoin`
- `Top 10 holders of PEPE with labels (use failover if Nansen fails)`

---

## Nansen capabilities (Ask tools)

All `nansen_*` tools hit Nansen REST via a shared gateway. Dashboard Smart Money uses the same holdings path.

### A — Smart Money & core token intel

| Tool | What you get |
| --- | --- |
| `nansen_smart_money_balances` | What Smart Money holds / is accumulating (24h change) |
| `nansen_token_holders` | Top holders with Pro labels |
| `nansen_token_info` | Mcap, volume, holders, traders |
| `nansen_token_who_bought_sold` | Who bought or sold on DEX in a date range |
| `nansen_token_flow_intelligence` | Cohort flows (SM, whales, exchanges, public figures, fresh wallets) |
| `nansen_search` | Search tokens / entities on Nansen |

#### Example prompts

- `What is Smart Money buying today?`
- `Show Smart Money accumulating tokens on ethereum, solana, and base — sort by 24h balance change`
- `Top 10 holders of PEPE on ethereum with labels`
- `Who are the whale holders of this token?`
- `Token info for PEPE — mcap, volume, holders`
- `Who bought PEPE in the last 24 hours?`
- `Who sold this token yesterday?`
- `Smart Money vs whale vs exchange flow snapshot for PEPE over 1d`
- `Search Nansen for PEPE`

---

### B — Wallet / address profiler

| Tool | What you get |
| --- | --- |
| `nansen_address_balances` | Current token balances |
| `nansen_address_counterparties` | Top counterparties |
| `nansen_address_related_wallets` | Related / first-degree wallets |
| `nansen_wallet_pnl_summary` | Trade PnL summary + top trades |
| `nansen_wallet_pnl` | Past trades and performance list |
| `nansen_address_transactions` | Transactions by address |
| `nansen_address_dex_trades` | DEX trades by address |
| `nansen_address_historical_balances` | Historical balances over a date range |

#### Example prompts

- `What’s in this wallet’s current balances on ethereum? <address>`
- `Top counterparties for <wallet>`
- `Show related wallets for <address>`
- `PnL summary for this wallet — top trades`
- `List recent PnL / past trades for <wallet>`
- `Recent transactions for <wallet> on ethereum`
- `DEX trades made by this wallet`
- `Historical balances for <wallet> over the last 7 days`

---

### C — Screeners, deeper token analytics, SM flows

| Tool | What you get |
| --- | --- |
| `nansen_token_screener` | Cross-chain token screener |
| `nansen_token_indicators` | Risk/reward (quant) indicators |
| `nansen_token_ohlcv` | OHLCV candles |
| `nansen_token_dex_trades` | Recent DEX trades for a token |
| `nansen_token_transfers` | Top transfers |
| `nansen_token_flows` | In/out flows by cohort |
| `nansen_token_pnl_leaderboard` | Trader PnL leaderboard for a token |
| `nansen_smart_money_netflows` | Aggregated SM netflows by token |
| `nansen_smart_money_dex_trades` | Recent SM DEX trades (~24h) |

#### Example prompts

- `Screen trending tokens on ethereum, solana, and base`
- `Nansen indicators / quant scores for this token`
- `OHLCV for PEPE over the last week`
- `Recent DEX trades for this token`
- `Biggest transfers of this token`
- `Inflows and outflows for PEPE from smart money and exchanges`
- `PnL leaderboard for traders of this token`
- `Which tokens is Smart Money net accumulating or distributing?`
- `Show recent Smart Money DEX trades`

---

### D — Perps (Hyperliquid) & prediction markets

| Tool | What you get |
| --- | --- |
| `nansen_smart_money_perp_trades` | Recent SM Hyperliquid perp trades |
| `nansen_hyperliquid_leaderboard` | Most profitable Hyperliquid addresses |
| `nansen_prediction_market_screener` | Browse Polymarket markets |
| `nansen_prediction_market_top_holders` | Largest holders of a market |
| `nansen_prediction_trades_by_market` | Recent trades for a market |

#### Example prompts

- `What is Smart Money trading on Hyperliquid perps right now?`
- `Show the Hyperliquid profitability leaderboard`
- `Browse active Polymarket prediction markets`
- `Who are the top holders of prediction market <marketId>?`
- `Recent trades for prediction market <marketId>`

---

## Multi-step investigation playbooks

Copy-paste these as conversation starters in Ask Specko.

### 1. Smart Money board → token deep dive

```
What is Smart Money buying today across ethereum, solana, and base?
Pick the top accumulating token and show:
1) token info
2) top 10 holders with labels
3) flow intelligence for 1d
4) who bought in the last day
```

### 2. Meme / token due diligence

```
Resolve PEPE on ethereum.
Then:
- market snapshot (CoinGecko + Nansen token info)
- top holders with labels
- smart money / whale / exchange flows (1d)
- who bought vs who sold recently
- GoPlus honeypot / tax / mint check
Summarize risks only from tool results.
```

### 3. Wallet profiling

```
Profile this wallet on ethereum: <address>
Include balances, counterparties, related wallets, PnL summary, and recent DEX trades.
Flag anything GoPlus marks as malicious.
```

### 4. Solana wallet quick look

```
For <solana_address>:
1) Helius SOL balance + token account count
2) Nansen current balances if available
3) Recent DEX trades if available
```

### 5. Trader leaderboard on a token

```
For this token, show the PnL leaderboard and recent DEX trades.
Who are the top profitable traders and are any labeled (exchange / smart money)?
```

### 6. Perps + prediction

```
Show Smart Money Hyperliquid perp trades and the Hyperliquid leaderboard.
Then browse Polymarket markets and summarize what’s most active.
```

---

## Ask vs Investigate vs Dashboard

| Question type | Best place |
| --- | --- |
| “What’s SM buying today?” / open Q&A | **Ask Specko** |
| Long case with evidence, findings, exportable report | **Investigate** |
| Glance at SM board / market pulse | **Dashboard** |

Investigate follow-ups can still use the tool-assisted agent for questions that need live data; Ask remains the default for exploratory chat.

---

## What SIC will *not* invent

- Holder tables, Smart Money boards, flows, PnL, or labels without a successful tool call
- Honeypot / tax conclusions without GoPlus
- Fabricated Nansen-shaped answers when the API returns 403 / credits / Pro errors

If a provider fails, expect a plain failure note (and for holders, possible Bitquery/Ethplorer failover via `token_top_holders`).

---

## Quick reference — all Ask tools

### Native
`resolve_target` · `solana_wallet_overview` · `token_security` · `address_security` · `coin_market_lookup` · `token_top_holders`

### Nansen — Smart Money
`nansen_smart_money_balances` · `nansen_smart_money_netflows` · `nansen_smart_money_dex_trades` · `nansen_smart_money_perp_trades`

### Nansen — Token
`nansen_token_holders` · `nansen_token_info` · `nansen_token_who_bought_sold` · `nansen_token_flow_intelligence` · `nansen_token_flows` · `nansen_token_dex_trades` · `nansen_token_transfers` · `nansen_token_ohlcv` · `nansen_token_indicators` · `nansen_token_pnl_leaderboard` · `nansen_token_screener`

### Nansen — Address
`nansen_address_balances` · `nansen_address_counterparties` · `nansen_address_related_wallets` · `nansen_wallet_pnl_summary` · `nansen_wallet_pnl` · `nansen_address_transactions` · `nansen_address_dex_trades` · `nansen_address_historical_balances`

### Nansen — Search / Perps / Prediction
`nansen_search` · `nansen_hyperliquid_leaderboard` · `nansen_prediction_market_screener` · `nansen_prediction_market_top_holders` · `nansen_prediction_trades_by_market`

---

## Notes for operators

- **API key:** `NANSEN_API_KEY` (Pro unlocks premium holder / PnL labels).
- **Credits:** Holders with `premium_labels=true` cost more; 403s usually mean plan/credits.
- **Extending:** Add a row to `apps/api/src/modules/providers/nansen/nansen.catalog.ts` — Ask tools generate from the catalog automatically.
- **Smoke:** `apps/api/scripts/smoke-nansen-ask.ts` (Smart Money + PEPE holders/flows/info).

---

*Last aligned with the Full Nansen Ask power catalog (Waves A–D) and native Ask tools.*
