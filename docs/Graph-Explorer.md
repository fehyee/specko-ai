# Graph Explorer — Capabilities

Route: **`/app/graph`**

Graph Explorer is SIC’s **relationship workspace**: wallets ↔ tokens ↔ counterparties on an interactive canvas. It answers *how entities are linked*, not *what Smart Money is buying* (that’s `/app/smart-money`) or *deep-dive one entity* (token/wallet hubs).

---

## What you can do

### 1. Seed an entity
Start a graph from:

| Seed method | How |
| --- | --- |
| Manual | Kind (wallet / token) + chain + address → **Seed & expand** |
| Deep link | `/app/graph?chain=ethereum&address=0x…&kind=wallet` |
| Investigation | `/app/graph?investigationId=<id>` (uses the case target) |
| Restore | Reloads the last **local snapshot** from browser storage |

Supported chains in the UI: `ethereum`, `solana`, `base`, `arbitrum`, `bsc`.

---

### 2. Expand relationships
Select a node and grow the graph. Each expand mode adds **nodes** and labeled **edges**.

#### From a **wallet**
| Mode | Source | Edge meaning |
| --- | --- | --- |
| **Counterparties** | Nansen | Top wallets this address interacted with |
| **Related** | Nansen | First-degree / related wallets (may include shared-funding style relations when labeled) |
| **BC out** | Breadcrumbs smart expand | Outgoing exposure cluster |
| **BC in** | Breadcrumbs smart expand | Incoming exposure cluster |
| **Expand all** | All of the above | One-shot wallet expand |

#### From a **token**
| Mode | Source | Edge meaning |
| --- | --- | --- |
| **Holders** | Nansen | Top holders → token (`holds`) |
| **Bought** | Nansen | Who bought recently → token |
| **Sold** | Nansen | Token → who sold recently |
| **Expand all** | All of the above | One-shot token expand |

You can keep expanding neighbors to build a multi-hop cluster on the canvas.

---

### 3. Inspect & act on nodes
With a node selected:

| Action | What it does |
| --- | --- |
| **Chart** | Open token chart (tokens only) |
| **Hub** | Open token or wallet profile |
| **Ask** | Jump to Ask Specko with a relationship prompt |
| **Investigate** | Create an investigation on that entity |
| **Watch** | Toggle watchlist |
| **Path from / Path to** | Fill the path-finder fields from the selected node |

Canvas: pan, zoom, minimap, drag nodes. Edge labels show relation type (and USD when available).

---

### 4. Path finding (“how does A reach B?”)

| Mode | Behavior |
| --- | --- |
| **Session path** | BFS on the **current canvas** graph. Both addresses must already be expanded onto the board. Highlights the hop edges. |
| **Breadcrumbs path** | Calls Breadcrumbs relationship finder between two addresses and merges any returned hops onto the canvas. |

Use **Session path** when you’ve already expanded a neighborhood. Use **Breadcrumbs path** for provider-side discovery (requires Breadcrumbs credits / plan access).

---

### 5. Risk coloring (cluster risk)
**Risk color** scores visible **wallet** nodes:

| Provider | Role |
| --- | --- |
| **GoPlus** (primary) | Address security flags → `low` / `medium` / `high` |
| **Breadcrumbs risk** | Optional score overlay when the plan allows |

Nodes tint by risk level; flags (e.g. mixer, phishing) show on the selected node when present.

---

### 6. Pin & export
| Action | What you get |
| --- | --- |
| **Export** | Downloads a JSON snapshot + saves to `localStorage` |
| **Pin to case** | Creates an investigation whose query embeds a graph summary, saves/downloads the snapshot, and opens the case |
| **Clear** | Empties the canvas (local snapshot remains until overwritten) |

Snapshot shape (v1): chain, seed, nodes, edges, `savedAt`.

---

## Edge legend

| Kind | Meaning |
| --- | --- |
| `counterparty` | Nansen interaction counterparty |
| `related` | Nansen related wallet |
| `shared_funding` | Related edge whose Nansen relation looks like funding/shared |
| `holder` | Wallet holds the token |
| `bought` / `sold` | DEX buy/sell cohort vs token |
| `exposure` | Breadcrumbs smart-expand in/out |
| `path` | Path-finder hop (session highlight or Breadcrumbs) |

---

## API surface

Base: `/api/v1/graph`

| Endpoint | Purpose |
| --- | --- |
| `POST /expand` | Expand wallet/token into nodes + edges |
| `POST /path` | Breadcrumbs relationship path between two addresses |
| `POST /risk` | Score wallet addresses (GoPlus + optional Breadcrumbs) |

---

## What this is *not*

- Not a full chain explorer or universal tx tracer
- Not Smart Money signal board (use `/app/smart-money`)
- Not a replacement for token/wallet hubs (use those for depth: balances, PnL, security detail)
- Breadcrumbs **path / smart expand / risk** depend on plan & credits — UI warns when those calls fail; Nansen expand + GoPlus risk + session path still work

---

## Quick test recipe

1. Open `/app/graph` (logged in; API on `:4000`).
2. Seed wallet `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045` on **ethereum**.
3. Click a neighbor → **Expand all**.
4. Hit **Risk color**.
5. Set **Path from** / **Path to** on two canvas wallets → **Session path**.
6. **Export** or **Pin to case**.

Token check: seed PEPE `0x6982508145454ce325ddbe47a25d4ec3d2311933` as **token** → holders / bought / sold.

---

## Product rule of thumb

| Job | Where |
| --- | --- |
| What is Smart Money doing *now*? | `/app/smart-money` |
| How are entities *linked*? | **`/app/graph`** |
| Deep dive one wallet/token | `/app/wallets/…` / `/app/tokens/…` |
| Free-form Q&A | `/app/ask` |
| Evidence case + report | `/app/investigations` |

---

*Aligned with Graph Explorer V1 + Later (expand, path-finding, risk coloring, Breadcrumbs expand, pin/export).*
