# PRD: Intelligence Layer — Window Stats & Research Automation

**Status:** Phase 0–1 implemented (`sic_token_window_stats` / `token.window_stats`)  
**Owner:** Specko AI  
**Surfaces:** Ask Specko (primary), Investigate (reuse), Token hub (optional later)  
**Mission (#6):** Stop searching. Just ask. — User provides the **question** and the **source**; SIC fetches data, calculates, and explains.

---

## Problem

Traders still assemble theses by hand across DEXs, explorers, holders, and wallet pages. SIC already surfaces feeds (holders, who-bought/sold, flows, SM boards). It does **not** yet act as a general statistical researcher over custom windows.

QA asks for: mean/median/% relationships, Smart Money active counts, cumulative volume, tax revenue estimates, and live DEX math on **user-requested** periods — not only vendor presets.

---

## Principles (locked with QA)

1. **Windows over “everything.”** Prefer explicit time windows. Full all-time history is best-effort when providers allow; always state window + sample limits.
2. **Providers set the timeline grid.** We do not invent sub-minute or arbitrary resolution the feed cannot support. Map the user request to the best supported window and say what was used (e.g. “asked 3m → used last available trade window ≈ 15m”).
3. **Estimate from what we have.** Incomplete coverage → estimate + basis (sample size, coverage, assumptions). Never invent dollars or counts without a payload.
4. **Stats that matter.** Prefer mean, median, percentiles, percentages, and relationships. Mode on continuous USD sizes is optional/low value.
5. **Not a DEX mirror.** Answers should combine raw feeds + SIC calculations — not paste a preset 1h/24h card.

---

## Goals

| ID | Goal | Success looks like |
| --- | --- | --- |
| G1 | Basic/relative stats on buys/sells/holders for a token window | “Average buy?”, “% bought vs sold?”, “volume in period?” answered from backend calc |
| G2 | Smart Money activity in a token | Count (or covered estimate) of SM wallets active in a defined window |
| G3 | Cumulative volume | Volume for custom range; all-time when provider supports |
| G4 | Team/deployer tax made | **Estimate** when fee recipient + inflows detectable; else clear “cannot estimate” |
| G5 | Custom periods | User can ask 3m / 6h / 3d / 1mo; SIC maps to provider-capable windows and computes |

Non-goals (this PRD): full behavioural clustering v1 (flippers / round-trippers / chart pressure) beyond what window stats unlock; replacing Investigate case UX; guaranteeing population-complete trade history.

---

## User inputs

- **Source:** token address, wallet, ENS/name, tx, or unambiguous symbol (+ **chain** when EVM-ambiguous)
- **Question:** natural language including optional custom period
- **Chain:** required for unmarked `0x` (existing policy)

---

## Solution shape

### Primary capability: `sic_token_window_stats`

**Input:** `chain`, `address`, `from`/`to` **or** `lookback` (minutes/hours/days), optional `includeSmartMoney`, `includeBuySellStats`

**Pipeline:**
1. Normalize window → clamp to provider limits; record `requestedWindow` vs `effectiveWindow`
2. Fetch best available raw rows (Nansen who-bought/sold, dex trades, flows, OHLCV; Bitquery failover where needed)
3. Compute aggregates in Nest (not in the LLM)
4. Return structured `summary` + `basis` + optional row samples

**Example output fields:**
- `volumeUsd`, `buyVolumeUsd`, `sellVolumeUsd`
- `tradeCount`, `buyerCount`, `sellerCount` (sample-aware)
- `meanBuyUsd`, `medianBuyUsd`, `meanSellUsd`, `medianSellUsd`
- `pctBuyVsSellVolume`, `pctWalletsBought` / sold when countable
- `smartMoneyActiveCount` + definition used
- `basis`: sampleSize, capped, effectiveWindow, sources, notes

### Secondary: `sic_tax_revenue_estimate` (later phase)

Resolve deployer/fee wallets from security + `sic_token_dev_leads`; sum detectable tax/fee inflows over window; label **estimate**.

### Reuse

- Extend patterns from `sic_holder_analysis` / `holder-concentration.ts`
- Ask tool + prompts: prefer window-stats for mean/volume/% questions
- Investigate can call the same capability during collection

---

## Phased build plan

### Phase 0 — Contract & honesty (0.5–1 day)

- Spec `effectiveWindow` mapping table per provider (Nansen enums vs dated lookbacks vs Bitquery)
- Shared response shape: `summary`, `basis`, `degraded`
- Prompt rules: never invent maths; narrate `basis`; say when window was widened/narrowed

**Exit:** Documented mapping + TypeScript types agreed.

### Phase 1 — P0 Window stats engine (#1, #3, #5) (3–5 days)

Ship `token.window_stats` + Ask tool `sic_token_window_stats`:

- Volume / buy-sell split / mean+median trade or who-bought sizes for effective window
- Holder-aware % only when we already have concentration or a defined sample
- Wire failover: Nansen → Bitquery where trades/volume allow
- Token hub optional strip later (Ask first)

**Exit criteria (QA examples):**
- “Average buy amount last 24h?” → numbers + basis  
- “How much volume in the last 3 days?” → cumulative for effective window  
- “What % of volume was buys vs sells?” → from computed split  
- Custom “last 6 hours” either computed or mapped with explicit note  

### Phase 2 — Smart Money active (#2) (1–2 days)

- Define **active** = SM-labeled wallet with buy/sell/flow in effective window (document definition)
- Count from SM who-bought/sold / SM dex trades / labeled holders as available
- Always return definition + whether count is complete or sample-capped

**Exit:** “How many Smart Money wallets are active in this token (last 7d)?” → estimate with basis.

### Phase 3 — Tax revenue estimate (#4) (2–4 days)

- Inputs: buy/sell tax rates + deployer/owner/fee recipient leads
- Aggregate inflows to fee/tax wallets over window when traceable
- Output: `estimatedTaxRevenueUsd`, `confidence`, `method`, or `unavailable`

**Exit:** For a known taxed token, either a reasoned estimate or an explicit unavailable reason — never a hallucinated number.

### Phase 4 — Behaviour lite (from QA narrative) (optional, 3–5 days)

Using window stats + wallet trade histories:
- Top sellers / buyers in window
- Repeat buy→quick sell (simple flip heuristic)
- % of top holders with sell activity in window  

Full round-trip / “affecting the chart” clustering stays backlog unless Phase 1–2 are solid.

---

## Acceptance checklist (product)

- [ ] User can ask windowed statistical questions without opening a DEX UI  
- [ ] Every numeric answer cites window + sample/coverage  
- [ ] Provider timeline limits are surfaced, not hidden  
- [ ] Tax answers are clearly **estimates** or **unavailable**  
- [ ] Unmarked EVM addresses still require chain selection  
- [ ] Prompts route mean/volume/%/SM-active/tax questions to the new tools — not free-math  

---

## Risks

| Risk | Mitigation |
| --- | --- |
| Provider caps (e.g. 25–50 rows) undercount | `basis.sampleSize` + “estimate” language |
| Preset-only timeframes | Map + disclose `effectiveWindow` |
| Tax routing opaque / multi-hop | Low confidence or unavailable |
| Cost/latency of trade pulls | Cap rows; cache by token+window; degrade gracefully |
| Model inventing stats | Tool-required fields only; prompt ban on invented maths |

---

## Open decisions (short)

1. Default window when user says “recent” → keep **7d** unless they specify?  
2. Phase 4 behaviour heuristics in scope for v1 or backlog?  
3. Expose window stats on token hub UI in Phase 1 or Ask-only first?

---

## One-line summary

Build a **backend window-stats intelligence layer** so Ask can answer research questions with real calculations under provider constraints — windows, estimates, and honesty — instead of mirroring DEX presets.
