import { scrubVendorNames } from '../../../common/provider-privacy';

/**
 * Declarative Nansen capability catalog.
 * Paths match https://docs.nansen.ai/api/overview.md (POST https://api.nansen.ai/api/v1/...).
 * Ask tools are generated from this list — add a row to expose a new Nansen endpoint.
 */

export type NansenGroup =
  | 'smart_money'
  | 'token'
  | 'address'
  | 'search'
  | 'screener'
  | 'prediction'
  | 'perps';

export type NansenWave = 'A' | 'B' | 'C' | 'D';

export type NansenCapability = {
  id: string;
  description: string;
  path: string;
  group: NansenGroup;
  wave: NansenWave;
  /** JSON Schema properties for the OpenAI tool */
  parameters: Record<string, unknown>;
  required?: string[];
  /** Patch thread memory from request args after success */
  memoryFromArgs?: 'token' | 'wallet' | 'tx';
  /** Inject premium_labels=true when Pro (holders / pnl leaderboards) */
  premiumLabels?: boolean;
  /**
   * Build request body from tool args + thread defaults.
   * Return null to signal missing required fields.
   */
  buildBody: (args: Record<string, unknown>, ctx: NansenCallContext) => Record<string, unknown> | null;
};

export type NansenCallContext = {
  activeToken?: { address: string; chain: string; symbol?: string | null };
  activeWallet?: { address: string; chain: string };
  activeTx?: { hash: string; chain: string };
};

function str(args: Record<string, unknown>, key: string, fallback = ''): string {
  const v = args[key];
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function num(args: Record<string, unknown>, key: string, fallback: number): number {
  const v = Number(args[key]);
  return Number.isFinite(v) ? v : fallback;
}

function tokenAddr(args: Record<string, unknown>, ctx: NansenCallContext): string {
  return str(args, 'tokenAddress') || str(args, 'token_address') || ctx.activeToken?.address || '';
}

function tokenChain(args: Record<string, unknown>, ctx: NansenCallContext): string | null {
  const raw = (
    str(args, 'chain') ||
    str(args, 'chainId') ||
    ctx.activeToken?.chain ||
    ''
  ).toLowerCase();
  if (!raw.trim()) return null;
  if (raw === 'hood' || raw === 'rh' || raw === 'robin hood') return 'robinhood';
  if (raw === 'eth' || raw === 'ether') return 'ethereum';
  return raw;
}

function requireToken(
  args: Record<string, unknown>,
  ctx: NansenCallContext,
): { token_address: string; chain: string } | null {
  const token_address = tokenAddr(args, ctx);
  const chain = tokenChain(args, ctx);
  if (!token_address || !chain) return null;
  return { token_address, chain };
}

function walletAddr(args: Record<string, unknown>, ctx: NansenCallContext): string {
  return str(args, 'walletAddress') || str(args, 'address') || ctx.activeWallet?.address || '';
}

function walletChain(args: Record<string, unknown>, ctx: NansenCallContext): string | null {
  const raw = (str(args, 'chain') || ctx.activeWallet?.chain || '').toLowerCase();
  if (!raw.trim()) return null;
  if (raw === 'hood' || raw === 'rh' || raw === 'robin hood') return 'robinhood';
  if (raw === 'eth' || raw === 'ether') return 'ethereum';
  return raw;
}

function requireWallet(
  args: Record<string, unknown>,
  ctx: NansenCallContext,
): { address: string; chain: string } | null {
  const address = walletAddr(args, ctx);
  const chain = walletChain(args, ctx);
  if (!address || !chain) return null;
  return { address, chain };
}

/** Nansen DateRangeFilter typically allows at most ~1 year. */
const NANSEN_MAX_RANGE_DAYS = 365;

function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Coerce Ask/tool date args into a Nansen DateRange.
 * Models often pass relative phrases, ISO datetimes, unix timestamps, or aliases —
 * raw passthrough caused Nansen 422 invalid_date_format / invalid_date_range.
 *
 * Prefer `lookbackDays` for "recent/latest" questions; omit dates to use the tool default window.
 */
function toIsoDate(raw: unknown, fallback: string): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallback : d.toISOString().slice(0, 10);
  }

  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (!s) return fallback;

  // YYYY-MM-DD or ISO-8601 datetime — take the calendar day in UTC
  const isoDay = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDay) {
    const day = isoDay[1];
    const d = new Date(`${day}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day) {
      return day;
    }
    // Rolled calendar (e.g. 2026-02-31) — reject
    return fallback;
  }

  // Unix seconds/ms as string
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const ms = s.length <= 10 ? n * 1000 : n;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallback : d.toISOString().slice(0, 10);
  }

  const lower = s.toLowerCase();
  if (lower === 'today' || lower === 'now') return todayIso();
  if (lower === 'yesterday') return isoDaysAgo(1);
  if (lower === 'last week' || lower === 'past week') return isoDaysAgo(7);
  if (lower === 'last month' || lower === 'past month') return isoDaysAgo(30);

  const relative =
    lower.match(/^(\d+)\s*d(?:ays?)?(?:\s+ago)?$/) ||
    lower.match(/^(\d+)\s*days?\s+ago$/) ||
    lower.match(/^(?:last|past)\s+(\d+)\s*days?$/);
  if (relative) {
    const days = Math.min(NANSEN_MAX_RANGE_DAYS, Math.max(0, Number(relative[1])));
    if (Number.isFinite(days)) return isoDaysAgo(days);
  }

  return fallback;
}

function pickRawDate(
  args: Record<string, unknown>,
  keys: string[],
  nestedKeys: string[],
): unknown {
  for (const key of keys) {
    const v = args[key];
    if (v != null && v !== '') return v;
  }
  const nested = args.date;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const obj = nested as Record<string, unknown>;
    for (const key of nestedKeys) {
      const v = obj[key];
      if (v != null && v !== '') return v;
    }
  }
  return undefined;
}

/** Shared OpenAI tool params for dated Nansen endpoints. */
const DATE_WINDOW_PARAMS: Record<string, unknown> = {
  lookbackDays: {
    type: 'integer',
    description:
      'General recent window: last N days ending today (1–365). Prefer this for "recent/latest/today" questions. Overrides dateFrom/dateTo when set.',
  },
  dateFrom: {
    type: 'string',
    description: 'YYYY-MM-DD (or ISO datetime). Use with dateTo for an exact range; otherwise prefer lookbackDays.',
  },
  dateTo: {
    type: 'string',
    description: 'YYYY-MM-DD (or ISO datetime). Defaults to today when omitted.',
  },
};

function dateRange(args: Record<string, unknown>, defaultDays = 1): { from: string; to: string } {
  const today = todayIso();
  const lookback = [num(args, 'lookbackDays', NaN), num(args, 'windowDays', NaN), num(args, 'days', NaN)].find(
    (n) => Number.isFinite(n) && n > 0,
  );

  if (lookback != null) {
    const days = Math.min(NANSEN_MAX_RANGE_DAYS, Math.max(1, Math.floor(lookback)));
    return { from: isoDaysAgo(days), to: today };
  }

  const defaultFrom = isoDaysAgo(Math.min(NANSEN_MAX_RANGE_DAYS, Math.max(1, defaultDays)));

  let from = toIsoDate(
    pickRawDate(args, ['dateFrom', 'date_from', 'from'], ['from', 'dateFrom', 'date_from']),
    defaultFrom,
  );
  let to = toIsoDate(
    pickRawDate(args, ['dateTo', 'date_to', 'to'], ['to', 'dateTo', 'date_to']),
    today,
  );

  if (to > today) to = today;
  if (from > today) from = today;

  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }

  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);
  const maxMs = NANSEN_MAX_RANGE_DAYS * 24 * 60 * 60 * 1000;
  if (Number.isFinite(fromMs) && Number.isFinite(toMs) && toMs - fromMs > maxMs) {
    from = new Date(toMs - maxMs).toISOString().slice(0, 10);
  }

  // Same calendar day: send a full UTC day so Nansen does not treat it as an empty instant.
  if (from === to) {
    return { from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` };
  }

  return { from, to };
}

function pagination(args: Record<string, unknown>, defaultPerPage = 25) {
  return {
    page: Math.max(1, num(args, 'page', 1)),
    per_page: Math.min(100, Math.max(1, num(args, 'limit', defaultPerPage))),
  };
}

export const NANSEN_CATALOG: NansenCapability[] = [
  // ─── Wave A ───────────────────────────────────────────────
  {
    id: 'nansen_smart_money_balances',
    description:
      'What Smart Money (smart traders & funds) is holding / accumulating today across chains. Use for "what is smart money buying", accumulating tokens, SM board. Sorted by 24h balance change by default.',
    path: '/api/v1/smart-money/holdings',
    group: 'smart_money',
    wave: 'A',
    parameters: {
      chains: {
        type: 'array',
        items: { type: 'string' },
        description: 'Chains e.g. ethereum, solana, base. Default ethereum+solana+base.',
      },
      limit: { type: 'integer', description: 'Max tokens (1–50). Default 25.' },
      minHolders: { type: 'integer', description: 'Min smart money holders. Default 1.' },
      orderBy: {
        type: 'string',
        enum: ['balance_24h_percent_change', 'value_usd', 'holders_count'],
        description: 'Default balance_24h_percent_change (accumulation).',
      },
    },
    buildBody: (args) => {
      const chains = Array.isArray(args.chains)
        ? (args.chains as string[])
        : ['ethereum', 'solana', 'base'];
      const orderField = str(args, 'orderBy', 'balance_24h_percent_change');
      const minHolders = num(args, 'minHolders', 1);
      const filters: Record<string, unknown> = {
        include_stablecoins: false,
        include_native_tokens: false,
      };
      if (minHolders > 0) filters.holders_count = { min: minHolders };
      return {
        chains,
        filters,
        pagination: pagination(args, 25),
        order_by: [{ field: orderField, direction: 'DESC' }],
      };
    },
  },
  {
    id: 'nansen_token_holders',
    description:
      'Top holders of a token with Nansen labels (Pro). Use for top 10 holders, whales, concentration. Prefer activeToken when user says "this token".',
    path: '/api/v1/tgm/holders',
    group: 'token',
    wave: 'A',
    premiumLabels: true,
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string', description: 'Token contract. Optional if activeToken set.' },
      chain: { type: 'string', description: 'Chain id (required for 0x unless activeToken.chain is set). Never invent ethereum.' },
      limit: { type: 'integer', description: '1–25. Default 10.' },
      labelType: {
        type: 'string',
        enum: ['all_holders', 'whale', 'smart_money', 'exchange', 'public_figure'],
        description: 'Default all_holders.',
      },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      const label_type = str(args, 'labelType', 'all_holders');
      return {
        token_address,
        chain,
        aggregate_by_entity: false,
        label_type,
        premium_labels: true,
        order_by: [{ field: 'token_amount', direction: 'DESC' }],
        pagination: pagination(args, 10),
      };
    },
  },
  {
    id: 'nansen_token_info',
    description: 'Token market stats: mcap, volume, holders, traders from Nansen TGM.',
    path: '/api/v1/tgm/token-information',
    group: 'token',
    wave: 'A',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      timeframe: {
        type: 'string',
        enum: ['5m', '1h', '6h', '12h', '1d', '7d'],
        description: 'Default 1d.',
      },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        timeframe: str(args, 'timeframe', '1d'),
      };
    },
  },
  {
    id: 'nansen_token_who_bought_sold',
    description:
      'Who bought or sold a token on DEX in a date range (Nansen labels). Use for net buyers/sellers. Prefer lookbackDays=7 for recent activity.',
    path: '/api/v1/tgm/who-bought-sold',
    group: 'token',
    wave: 'A',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      buyOrSell: { type: 'string', enum: ['BUY', 'SELL'], description: 'Default BUY.' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        buy_or_sell: str(args, 'buyOrSell', 'BUY').toUpperCase(),
        date: dateRange(args, 7),
        pagination: pagination(args, 25),
        order_by: [{ field: 'bought_volume_usd', direction: 'DESC' }],
      };
    },
  },
  {
    id: 'nansen_token_flow_intelligence',
    description:
      'Flow snapshot by cohort (Smart Money, whales, exchanges, public figures, fresh wallets) for a token. Use for "smart money flow", accumulation vs distribution.',
    path: '/api/v1/tgm/flow-intelligence',
    group: 'token',
    wave: 'A',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      timeframe: {
        type: 'string',
        enum: ['5m', '1h', '6h', '12h', '1d', '7d'],
        description: 'Default 1d.',
      },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        timeframe: str(args, 'timeframe', '1d'),
      };
    },
  },
  {
    id: 'nansen_search',
    description: 'Search Nansen for tokens / entities by query string.',
    path: '/api/v1/search',
    group: 'search',
    wave: 'A',
    parameters: {
      query: { type: 'string' },
      chain: { type: 'string', description: 'Optional chain filter. Omit when searching across chains.' },
      resultType: { type: 'string', description: 'Default token.' },
    },
    required: ['query'],
    buildBody: (args) => {
      const query = str(args, 'query');
      if (!query) return null;
      const chain = str(args, 'chain');
      return {
        query,
        ...(chain ? { chain } : {}),
        result_type: str(args, 'resultType', 'token'),
        max_results: 8,
      };
    },
  },

  // ─── Wave B ───────────────────────────────────────────────
  {
    id: 'nansen_address_balances',
    description: 'Current token balances for a wallet address (Nansen profiler).',
    path: '/api/v1/profiler/address/current-balance',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_address_counterparties',
    description: 'Top counterparties a wallet has interacted with.',
    path: '/api/v1/profiler/address/counterparties',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 30),
        pagination: pagination(args, 20),
      };
    },
  },
  {
    id: 'nansen_address_related_wallets',
    description: 'Related wallets / first-degree relations for an address.',
    path: '/api/v1/profiler/address/related-wallets',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return { address, chain };
    },
  },
  {
    id: 'nansen_wallet_pnl_summary',
    description: 'Wallet trade PnL summary including top trades.',
    path: '/api/v1/profiler/address/pnl-summary',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 30),
      };
    },
  },
  {
    id: 'nansen_wallet_pnl',
    description: 'Past trades and performance for a wallet (PnL list).',
    path: '/api/v1/profiler/address/pnl',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 30),
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_address_transactions',
    description: 'Transactions made by an address.',
    path: '/api/v1/profiler/address/transactions',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 30),
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_address_dex_trades',
    description: 'DEX trades made by an address.',
    path: '/api/v1/profiler/dex-trades',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 30),
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_address_historical_balances',
    description: 'Historical token balances for a wallet.',
    path: '/api/v1/profiler/address/historical-balances',
    group: 'address',
    wave: 'B',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
    },
    buildBody: (args, ctx) => {
      const required = requireWallet(args, ctx);
      if (!required) return null;
      const { address, chain } = required;
      return {
        address,
        chain,
        date: dateRange(args, 7),
      };
    },
  },

  // ─── Wave C ───────────────────────────────────────────────
  {
    id: 'nansen_token_screener',
    description:
      'Live Token Screener across chains — volume, liquidity, mcap, price change, smart money / whale filters. Point-in-time only (not historical snapshots).',
    path: '/api/v1/token-screener',
    group: 'screener',
    wave: 'C',
    parameters: {
      chains: {
        type: 'array',
        items: { type: 'string' },
        description: '1–5 chains. Default ethereum, solana, base.',
      },
      timeframe: {
        type: 'string',
        enum: ['5m', '10m', '1h', '6h', '24h', '7d', '30d'],
        description: 'Required window. Default 24h.',
      },
      traderType: {
        type: 'string',
        enum: ['all', 'sm', 'whale', 'public_figure', 'trending'],
        description: 'Filter by trader cohort. Default all.',
      },
      includeStablecoins: {
        type: 'boolean',
        description: 'Include stablecoins. Default false for discovery.',
      },
      orderBy: {
        type: 'string',
        enum: [
          'volume',
          'buy_volume',
          'sell_volume',
          'price_change',
          'market_cap_usd',
          'liquidity',
          'netflow',
          'nof_traders',
          'token_age_days',
        ],
        description: 'Sort field. Default volume.',
      },
      orderDirection: {
        type: 'string',
        enum: ['ASC', 'DESC'],
        description: 'Default DESC.',
      },
      minMarketCap: { type: 'number' },
      maxMarketCap: { type: 'number' },
      minVolume: { type: 'number' },
      minLiquidity: { type: 'number' },
      minPriceChange: { type: 'number' },
      maxTokenAgeDays: { type: 'number' },
      limit: { type: 'integer', description: '1–100. Default 25.' },
      page: { type: 'integer' },
    },
    buildBody: (args) => {
      const chainsRaw = Array.isArray(args.chains)
        ? (args.chains as string[])
        : ['ethereum', 'solana', 'base'];
      const chains = chainsRaw.map((c) => String(c).toLowerCase()).slice(0, 5);
      const timeframe = str(args, 'timeframe', '24h') || '24h';
      const orderField = str(args, 'orderBy', 'volume') || 'volume';
      const orderDirection = (str(args, 'orderDirection', 'DESC') || 'DESC').toUpperCase();
      const traderType = str(args, 'traderType', 'all') || 'all';

      const filters: Record<string, unknown> = {
        include_stablecoins: args.includeStablecoins === true,
      };
      // Nansen accepts all|sm|whale|public_figure. Map legacy "trending" → all.
      if (traderType && traderType !== 'all' && traderType !== 'trending') {
        filters.trader_type = traderType;
      }

      const mcap: Record<string, number> = {};
      if (args.minMarketCap != null && Number.isFinite(Number(args.minMarketCap))) {
        mcap.min = Number(args.minMarketCap);
      }
      if (args.maxMarketCap != null && Number.isFinite(Number(args.maxMarketCap))) {
        mcap.max = Number(args.maxMarketCap);
      }
      if (Object.keys(mcap).length) filters.market_cap_usd = mcap;

      if (args.minVolume != null && Number.isFinite(Number(args.minVolume))) {
        filters.volume = { min: Number(args.minVolume) };
      }
      if (args.minLiquidity != null && Number.isFinite(Number(args.minLiquidity))) {
        filters.liquidity = { min: Number(args.minLiquidity) };
      }
      if (args.minPriceChange != null && Number.isFinite(Number(args.minPriceChange))) {
        filters.price_change = { min: Number(args.minPriceChange) };
      }
      if (args.maxTokenAgeDays != null && Number.isFinite(Number(args.maxTokenAgeDays))) {
        filters.token_age_days = { max: Number(args.maxTokenAgeDays) };
      }

      return {
        chains: chains.length ? chains : ['ethereum', 'solana', 'base'],
        timeframe,
        filters,
        order_by: [{ field: orderField, direction: orderDirection === 'ASC' ? 'ASC' : 'DESC' }],
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_token_indicators',
    description: 'Nansen risk/reward indicators (quant scores) for a token.',
    path: '/api/v1/tgm/indicators',
    group: 'token',
    wave: 'C',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return { token_address, chain };
    },
  },
  {
    id: 'nansen_token_ohlcv',
    description: 'OHLCV price candles for a token. Pass timeframe (1m–1d) and optional dateFrom/dateTo.',
    path: '/api/v1/tgm/token-ohlcv',
    group: 'token',
    wave: 'C',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      timeframe: {
        type: 'string',
        enum: ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'],
        description: 'Candle resolution. Default 1h.',
      },
      ...DATE_WINDOW_PARAMS,
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        timeframe: str(args, 'timeframe', '1h') || '1h',
        date: dateRange(args, 7),
      };
    },
  },
  {
    id: 'nansen_token_dex_trades',
    description:
      'Recent DEX trades for a token. Requires a date window — omit dates to use last 7 days, or pass lookbackDays.',
    path: '/api/v1/tgm/dex-trades',
    group: 'token',
    wave: 'C',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        date: dateRange(args, 7),
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_token_transfers',
    description:
      'Top token transfers for a token. Requires a date window — omit dates to use last 7 days, or pass lookbackDays.',
    path: '/api/v1/tgm/transfers',
    group: 'token',
    wave: 'C',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        date: dateRange(args, 7),
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_token_flows',
    description:
      'Inflow/outflow of a token from smart money, exchanges, whales, etc. Prefer lookbackDays=7 for recent flow.',
    path: '/api/v1/tgm/flows',
    group: 'token',
    wave: 'C',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      ...DATE_WINDOW_PARAMS,
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        date: dateRange(args, 7),
      };
    },
  },
  {
    id: 'nansen_token_pnl_leaderboard',
    description: 'PnL leaderboard for traders of a token.',
    path: '/api/v1/tgm/pnl-leaderboard',
    group: 'token',
    wave: 'C',
    premiumLabels: true,
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: { type: 'string' },
      limit: { type: 'integer' },
    },
    buildBody: (args, ctx) => {
      const required = requireToken(args, ctx);
      if (!required) return null;
      const { token_address, chain } = required;
      return {
        token_address,
        chain,
        premium_labels: true,
        pagination: pagination(args, 25),
      };
    },
  },
  {
    id: 'nansen_smart_money_netflows',
    description: 'Aggregated Smart Money netflows — which tokens SM is accumulating or distributing.',
    path: '/api/v1/smart-money/netflow',
    group: 'smart_money',
    wave: 'C',
    parameters: {
      chains: { type: 'array', items: { type: 'string' } },
      limit: { type: 'integer' },
    },
    buildBody: (args) => ({
      chains: Array.isArray(args.chains) ? args.chains : ['ethereum', 'solana', 'base'],
      filters: {
        include_stablecoins: false,
        include_native_tokens: false,
      },
      pagination: pagination(args, 25),
      order_by: [{ field: 'net_flow_24h_usd', direction: 'DESC' }],
    }),
  },
  {
    id: 'nansen_smart_money_dex_trades',
    description: 'Recent DEX trades by Smart Money wallets (last ~24h).',
    path: '/api/v1/smart-money/dex-trades',
    group: 'smart_money',
    wave: 'C',
    parameters: {
      chains: { type: 'array', items: { type: 'string' } },
      limit: { type: 'integer' },
    },
    buildBody: (args) => ({
      chains: Array.isArray(args.chains) ? args.chains : ['ethereum', 'solana', 'base'],
      pagination: pagination(args, 25),
    }),
  },

  // ─── Wave D ───────────────────────────────────────────────
  {
    id: 'nansen_smart_money_perp_trades',
    description: 'Recent Hyperliquid perp trades by Smart Money.',
    path: '/api/v1/smart-money/perp-trades',
    group: 'perps',
    wave: 'D',
    parameters: {
      limit: { type: 'integer' },
    },
    buildBody: (args) => ({
      pagination: pagination(args, 25),
    }),
  },
  {
    id: 'nansen_hyperliquid_leaderboard',
    description: 'Most profitable Hyperliquid addresses leaderboard.',
    path: '/api/v1/perp-leaderboard',
    group: 'perps',
    wave: 'D',
    parameters: {
      limit: { type: 'integer' },
    },
    buildBody: (args) => ({
      pagination: pagination(args, 25),
    }),
  },
  {
    id: 'nansen_prediction_market_screener',
    description: 'Browse Polymarket prediction markets (Nansen).',
    path: '/api/v1/prediction-market/market-screener',
    group: 'prediction',
    wave: 'D',
    parameters: {
      limit: { type: 'integer' },
    },
    buildBody: (args) => ({
      pagination: pagination(args, 25),
    }),
  },
  {
    id: 'nansen_prediction_market_top_holders',
    description: 'Largest position holders for a prediction market.',
    path: '/api/v1/prediction-market/top-holders',
    group: 'prediction',
    wave: 'D',
    parameters: {
      marketId: { type: 'string' },
      limit: { type: 'integer' },
    },
    required: ['marketId'],
    buildBody: (args) => {
      const market_id = str(args, 'marketId');
      if (!market_id) return null;
      return { market_id, pagination: pagination(args, 25) };
    },
  },
  {
    id: 'nansen_prediction_trades_by_market',
    description: 'Recent trades for a prediction market.',
    path: '/api/v1/prediction-market/trades-by-market',
    group: 'prediction',
    wave: 'D',
    parameters: {
      marketId: { type: 'string' },
      limit: { type: 'integer' },
    },
    required: ['marketId'],
    buildBody: (args) => {
      const market_id = str(args, 'marketId');
      if (!market_id) return null;
      return { market_id, pagination: pagination(args, 25) };
    },
  },
];

export const NANSEN_BY_ID = Object.fromEntries(
  NANSEN_CATALOG.map((c) => [c.id, c]),
) as Record<string, NansenCapability>;

export function nansenCatalogAsOpenAiTools() {
  return NANSEN_CATALOG.map((cap) => ({
    type: 'function' as const,
    function: {
      name: cap.id,
      description: scrubVendorNames(`[SIC ${cap.group}] ${cap.description}`),
      parameters: {
        type: 'object',
        properties: cap.parameters,
        required: cap.required ?? [],
      },
    },
  }));
}
