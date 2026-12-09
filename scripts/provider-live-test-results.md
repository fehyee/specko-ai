# Provider Live Smoke Tests

**Date:** 2026-07-31  
**Purpose:** One live query per provider from `Project Bible/16-providers.md`  
**Secrets:** Not recorded in this file  
**Updated:** 2026-07-31 afternoon — subscription notes + CoinStats status

---

## Summary

| Provider | Channel | Test | Result | Notes |
|----------|---------|------|--------|-------|
| Helius | MCP | SOL balance | **PASS** | Live lamports returned |
| Nansen | MCP | Search `SOL` on Solana | **PASS** | Live price ~$73.44 |
| Bitquery | MCP | Label lookup `binance` | **PASS** | Millions of labeled addresses |
| Breadcrumbs | MCP | Attribution for Vitalik | **PASS** | Risk endpoint returned 403 |
| GoPlus | REST | USDT token security | **PASS** | Honeypot/tax/holders returned |
| DexScreener | REST | Search `SOL` | **PASS** | Free API, no key |
| CoinStats | MCP (OAuth) | Bitcoin / coins | **PASS** | Works when authenticated in Cursor; MCP is URL-only + OAuth (not Bearer key) |
| LunarCrush | MCP + REST | Topic `bitcoin` | **PASS** | New key active — Individual plan, full metrics (retested 2026-07-31) |
| DEXTools | REST | USDT token + info | **PASS** | Paid key works on `trial` plan path · X-API-KEY header |
| OpenAI | REST `/v1/responses` | Haiku via `gpt-5.5` | **PASS** | Live response completed; wired into AI explain path |
| Arkham | — | — | **SKIP** | Not provisioned in bible |
| Bubblemaps | — | — | **SKIP** | Not provisioned in bible |

**Score: 10 PASS · 0 DEFER · 2 SKIP**

---

## Reminder — subscribe later, then retest

### LunarCrush — PASS (updated 2026-07-31)

- New API key configured in `.env`, `~/.cursor/mcp.json`, and `16-providers.md`
- MCP `auth` → **Individual** subscription, 10/min · 2000/day, *All data is available*
- MCP `topic` (`bitcoin`) → full live metrics (price, Galaxy Score, engagements, sentiment, creators)
- Sample: BTC ≈ **$62,676** · Galaxy Score **59.4** · 24h engagements **131.6M** · sentiment **77%**

### DEXTools — PASS (updated 2026-07-31)

- New paid API key configured in `.env` and `16-providers.md`
- Working endpoint plan path: **`trial`**
- Auth header: **`X-API-KEY`**
- Base: `https://public-api.dextools.io/trial/v2/...`
- Live USDT (`0xdac1…831ec7`):
  - Name: **Tether USD** (`USDT`)
  - Honeypot: **no** · open source: **yes**
  - Holders: **15,679,875**
  - Market cap: **~$91.97B**
- Note: `standard` / `advanced` / `pro` paths return 403 for this key — use **`trial`** in the URL path

---

## 1. Helius — PASS

- **Tool:** `heliusWallet.getBalance`
- **Input:** `vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg`
- **Live result:** `0.039869364 SOL` (39,869,364 lamports)

---

## 2. Nansen — PASS

- **Tool:** `general_search`
- **Input:** query=`SOL`, type=`token`, chain=`solana`, max=3
- **Live result (top row):**
  - Solana / SOL
  - Mint: `So11111111111111111111111111111111111111112`
  - Price USD: **73.435**
  - Volume 24h USD: **5.9B**

Also returned Jito Staked SOL (JITOSOL) at ~$94.78.

---

## 3. Bitquery — PASS

- **Tool:** `find_label_values`
- **Input:** query=`binance`, limit=5
- **Live result samples:**
  - `cex-deposit-address` / `binance-deposit` → **16,092,531** addresses
  - `cex-deposit-address` / `binance-us-deposit` → **29,761**
  - `otc-desk` / `binance` → **13,975**

---

## 4. Breadcrumbs — PASS (attribution) / FAIL (risk)

- **Auth:** `mcp_auth` succeeded
- **Tool A:** `GET_riskaddress` for Vitalik on ETH → **403 Forbidden Access** (likely plan/feature gate)
- **Tool B:** `POST_attributionaddress` for `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045`
- **Live result:**
  - Entity: **Vitalik Buterin**
  - ENS: vitalik.eth
  - First tx: 2015-09-28
  - Last tx: 2026-07-31
  - Total txs: **501,081**

---

## 5. GoPlus — PASS (REST)

- **Endpoint:** `GET /api/v1/token_security/1?contract_addresses=0xdac1…831ec7` (USDT)
- **Live result:**
  - Name: **Tether USD** (`USDT`)
  - Honeypot: `0`
  - Buy tax: `0`
  - Holders: **15,678,764**
  - Listed on CEX: Binance, Coinbase
  - Open source: `1`

---

## 6. DexScreener — PASS (REST, free)

- **Endpoint:** `GET /latest/dex/search?q=SOL`
- **Live result:**
  - Pairs returned: **30**
  - Top: **SOL/USDC** on Aerodrome
  - Price USD: **73.54**

---

## 7. CoinStats — PASS (user-verified MCP)

- **Config:** URL-only `https://mcp.coinstats.app/mcp` (matches bible). Uses **Cursor OAuth**, not the OpenAPI Bearer/`X-API-KEY` header.
- **User confirmation:** works when tested in Cursor after authenticating.
- **Agent note:** first automated run failed with 401 because we forced an API-key header. Config corrected back to OAuth URL-only. Re-auth popup was declined in a later agent retry — rely on user OAuth session for MCP use.
- **REST OpenAPI key in `.env`:** still returns 401 from this environment; keep for backend wiring once the OpenAPI key is confirmed in https://openapi.coinstats.app.

---

## 8. LunarCrush — PASS

### Retest 2026-07-31 (new API key)

- Subscription: **Individual** (full data unlocked)
- MCP `topic` bitcoin returned live social + market metrics
- See reminder section for the live sample snapshot

---

## 9. DEXTools — PASS

### Retest 2026-07-31 (paid API key)

- Header: `X-API-KEY`
- Plan path: `trial` (`standard`/`pro` 403 for this key)
- USDT live: Tether USD · honeypot=no · holders≈15.7M · mcap≈$92B
- See reminder section for endpoint details

---

## 10–11. Arkham / Bubblemaps — SKIP

No API keys or MCP config in `16-providers.md` yet.

---

## Recommended next steps

1. **CoinStats** — keep MCP OAuth; separately confirm OpenAPI key for Nest backend if REST is needed
2. **Breadcrumbs** — risk endpoints may need a higher tier; attribution already works
3. Continue product build: Investigation UI (chat + evidence panel)

---

## Re-run checklist

```text
[x] Helius balance
[x] Nansen token search
[x] Bitquery label values
[x] Breadcrumbs attribution
[x] GoPlus token security
[x] DexScreener search
[x] CoinStats (MCP OAuth — user verified)
[x] LunarCrush topic — PASS (new key)
[x] DEXTools token — PASS (paid key, trial plan path)
[x] OpenAI Responses gpt-5.5 — PASS (haiku smoke + explain path wired)
```
