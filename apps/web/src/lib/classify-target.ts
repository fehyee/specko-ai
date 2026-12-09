export type TargetFamily = 'evm' | 'solana' | 'bitcoin' | 'question' | 'unknown';
export type TargetKind = 'wallet' | 'token' | 'contract' | 'question' | 'unknown';
export type DetectedMode = 'auto' | 'wallet' | 'token' | 'contract';

export type ChainCandidate = {
  chainId: string;
  chainName: string;
  hasCode?: boolean;
  isToken?: boolean;
  tokenName?: string;
  tokenSymbol?: string;
  source: string;
};

export type PreviewMetricTone = 'ok' | 'warn' | 'bad' | 'neutral';

export type PreviewMetric = {
  key: string;
  label: string;
  value: string;
  hint?: string;
  tone?: PreviewMetricTone;
};

export type TargetPreview = {
  kind: 'token' | 'wallet' | 'contract' | 'bitcoin' | 'question' | 'idle' | 'movers';
  title: string;
  subtitle?: string;
  address?: string;
  chainId?: string;
  chainName?: string;
  imageUrl?: string;
  priceUsd?: string;
  change24h?: number;
  confidence: number;
  security?: {
    label: string;
    tone: PreviewMetricTone;
    detail?: string;
  };
  metrics: PreviewMetric[];
  sources: string[];
  moversSide?: 'gainers' | 'losers' | 'hot';
  list?: MoverListItem[];
};

export type TargetClassification = {
  query: string;
  extracted?: string;
  family: TargetFamily;
  kind: TargetKind;
  mode: DetectedMode;
  chainId?: string;
  chainName?: string;
  confidence: number;
  label: string;
  ambiguous: boolean;
  candidates: ChainCandidate[];
  reasons: string[];
  preview?: TargetPreview;
};

export type HeuristicClassification = {
  query: string;
  extracted?: string;
  family: TargetFamily;
  kindHint: TargetKind;
  confidence: number;
  label: string;
};

const EVM_RE = /\b(0x[a-fA-F0-9]{40})\b/;
const SOLANA_RE = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/;
/** Legacy 1…/3… (26–35) or bech32 bc1… — checked before Solana (overlap at 32–35 chars). */
const BTC_RE = /\b(bc1[a-z0-9]{25,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\b/i;

export function extractEvmAddress(query: string) {
  return query.match(EVM_RE)?.[1];
}

export function extractBitcoinAddress(query: string) {
  return query.match(BTC_RE)?.[1];
}

export function looksLikeBitcoinAddress(value: string) {
  return /^(bc1[a-z0-9]{25,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/i.test(value);
}

export function extractSolanaAddress(query: string) {
  const match = query.match(SOLANA_RE)?.[1];
  if (!match || match.startsWith('0x')) return undefined;
  if (/^[0-9]+$/.test(match)) return undefined;
  if (looksLikeBitcoinAddress(match)) return undefined;
  return match;
}

export function looksLikeSolanaAddress(value: string) {
  return (
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) &&
    !value.startsWith('0x') &&
    !looksLikeBitcoinAddress(value)
  );
}

/** Instant offline preview — same rules as API heuristics. */
export function classifyHeuristically(rawQuery: string): HeuristicClassification {
  const query = rawQuery.trim();
  if (!query) {
    return {
      query,
      family: 'unknown',
      kindHint: 'unknown',
      confidence: 0,
      label: 'Empty query',
    };
  }

  const evm = extractEvmAddress(query);
  if (evm) {
    return {
      query,
      extracted: evm,
      family: 'evm',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'EVM address (detecting…)',
    };
  }

  const sol = extractSolanaAddress(query);
  const btc = extractBitcoinAddress(query);

  // Prefer Solana for longer base58 (36–44). Keep short 1…/3… as Bitcoin.
  if (sol && looksLikeSolanaAddress(sol) && sol.length >= 36) {
    return {
      query,
      extracted: sol,
      family: 'solana',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'Solana address (detecting…)',
    };
  }

  if (btc) {
    return {
      query,
      extracted: btc,
      family: 'bitcoin',
      kindHint: 'wallet',
      confidence: 0.75,
      label: 'Bitcoin wallet',
    };
  }

  if (sol && looksLikeSolanaAddress(sol)) {
    return {
      query,
      extracted: sol,
      family: 'solana',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'Solana address (detecting…)',
    };
  }

  if (/[a-zA-Z]{3,}/.test(query) && query.split(/\s+/).length >= 2) {
    return {
      query,
      family: 'question',
      kindHint: 'question',
      confidence: 0.7,
      label: 'Natural-language question',
    };
  }

  return {
    query,
    family: 'unknown',
    kindHint: 'unknown',
    confidence: 0.2,
    label: 'Unrecognized input',
  };
}

function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return 'http://localhost:4000';
  return raw.replace(/\/$/, '');
}

function apiHeaders(extra?: HeadersInit): HeadersInit {
  return {
    'Content-Type': 'application/json',
    // Skip ngrok free-tier browser interstitial for fetch requests.
    'ngrok-skip-browser-warning': '1',
    ...extra,
  };
}

export async function classifyTargetRemote(query: string): Promise<TargetClassification> {
  const base = apiBaseUrl();
  const response = await fetch(`${base}/api/v1/classify`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ query }),
  });

  if (!response.ok) {
    throw new Error(`Classify failed (${response.status})`);
  }

  const json = (await response.json()) as { success: boolean; data: TargetClassification };
  return json.data;
}

export type RankTokenStats = {
  priceUsd?: string;
  change24h?: number;
  marketCapUsd?: number;
  liquidityUsd?: number;
  volumeUsd?: number;
  holdersCount?: number;
  isHoneypot?: boolean;
};

export type MoverListItem = {
  rank: number;
  symbol: string;
  name?: string;
  address: string;
  chainId?: string;
  priceUsd?: string;
  change24h?: number;
  changeLabel?: string;
  exchange?: string;
  imageUrl?: string;
} & RankTokenStats;

export type MarketMoversPayload = {
  side: 'gainers' | 'losers';
  chainId: string;
  chainName: string;
  title: string;
  subtitle: string;
  items: MoverListItem[];
};

export type MoversIntent = {
  side: 'gainers' | 'losers';
  chain: string;
  label: string;
};

/** Chain aliases → SIC chainId (longest aliases first when matching). */
const MOVERS_CHAIN_ALIASES: Array<{ chain: string; name: string; aliases: string[] }> = [
  { chain: 'ethereum', name: 'Ethereum', aliases: ['ethereum', 'ether', 'eth'] },
  { chain: 'solana', name: 'Solana', aliases: ['solana', 'sol'] },
  { chain: 'robinhood', name: 'Robinhood', aliases: ['robinhood', 'hood', 'rh'] },
  { chain: 'arbitrum', name: 'Arbitrum', aliases: ['arbitrum', 'arb'] },
  { chain: 'optimism', name: 'Optimism', aliases: ['optimism', 'op'] },
  { chain: 'polygon', name: 'Polygon', aliases: ['polygon', 'matic', 'pol'] },
  { chain: 'base', name: 'Base', aliases: ['base'] },
  { chain: 'bsc', name: 'BNB Chain', aliases: ['bnb chain', 'binance', 'bnb', 'bsc'] },
  { chain: 'avalanche', name: 'Avalanche', aliases: ['avalanche', 'avax'] },
  { chain: 'fantom', name: 'Fantom', aliases: ['fantom', 'ftm'] },
  { chain: 'cronos', name: 'Cronos', aliases: ['cronos', 'cro'] },
];

const ALL_MOVERS_ALIASES = MOVERS_CHAIN_ALIASES.flatMap((entry) =>
  entry.aliases
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((alias) => ({ alias, chain: entry.chain, name: entry.name })),
).sort((a, b) => b.alias.length - a.alias.length);

/**
 * Parse free-text like "gainers on base", "top losers solana", "ETH gainers".
 * Defaults to Ethereum when a side is present but no chain is named.
 */
export function parseMoversIntent(raw: string): MoversIntent | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text || text.length > 80) return null;

  const gainerAt = text.search(/\bgainers?\b/);
  const loserAt = text.search(/\blosers?\b/);
  if (gainerAt < 0 && loserAt < 0) return null;

  let side: 'gainers' | 'losers';
  if (gainerAt >= 0 && loserAt >= 0) {
    side = gainerAt <= loserAt ? 'gainers' : 'losers';
  } else {
    side = gainerAt >= 0 ? 'gainers' : 'losers';
  }

  let chain = 'ethereum';
  let chainName = 'Ethereum';
  for (const entry of ALL_MOVERS_ALIASES) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      chain = entry.chain;
      chainName = entry.name;
      break;
    }
  }

  return {
    side,
    chain,
    label: `Top ${side === 'gainers' ? 'Gainers' : 'Losers'} on ${chainName}`,
  };
}

function chainDisplayName(chain: string) {
  return MOVERS_CHAIN_ALIASES.find((entry) => entry.chain === chain)?.name ?? chain;
}

function formatMoverPrice(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return undefined;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  if (value >= 0.000001) return `$${value.toFixed(8)}`;
  return `$${value.toExponential(2)}`;
}

function formatMoverChange(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  const abs = Math.abs(value);
  if (abs >= 100) return `${sign}${value.toFixed(0)}%`;
  return `${sign}${value.toFixed(2)}%`;
}

/**
 * "Hottest tokens on Robinhood" and similar. Defaults to Robinhood when no chain is named.
 * Gainers/losers phrases stay on the movers parser.
 */
export function parseHottestIntent(raw: string): { chain: string; chainName: string; label: string } | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text || text.length > 80) return null;
  if (/\bgainers?\b/.test(text) || /\blosers?\b/.test(text)) return null;
  if (!/\b(hottest|trending)\b/.test(text) && !/\bhot tokens\b/.test(text)) return null;

  let chain = 'robinhood';
  let chainName = 'Robinhood';
  for (const entry of ALL_MOVERS_ALIASES) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      chain = entry.chain;
      chainName = entry.name;
      break;
    }
  }

  return {
    chain,
    chainName,
    label: `Hottest tokens on ${chainName}`,
  };
}

type TrendingRankItem = {
  address?: string;
  symbol?: string | null;
  name?: string | null;
  logoUrl?: string | null;
  logo?: string | null;
  chainId?: string;
  priceUsd?: number | null;
  price?: number | null;
  changePct?: number | null;
  changePct24h?: number | null;
  price_change_percent?: number | null;
  marketCapUsd?: number | null;
  market_cap?: number | null;
  liquidityUsd?: number | null;
  liquidity?: number | null;
  volumeUsd?: number | null;
  volume?: number | null;
  holdersCount?: number | null;
  holder_count?: number | null;
  isHoneypot?: boolean | null;
  is_honeypot?: boolean | number | null;
};

function grabJsonNumber(window: string, key: string): number | undefined {
  const match = window.match(new RegExp(`"${key}":(-?\\d+(?:\\.\\d+)?|"-?\\d+(?:\\.\\d+)?")`));
  const raw = match?.[1];
  if (!raw) return undefined;
  const n = Number(raw.replace(/"/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

function positiveRankNumber(value: number | null | undefined): number | undefined {
  if (value == null || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

function formatCompactUsd(value?: number): string | undefined {
  if (value == null || !Number.isFinite(value) || value <= 0) return undefined;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toPrecision(3)}`;
}

function formatHolderCount(value?: number): string | undefined {
  if (value == null || !Number.isFinite(value) || value <= 0) return undefined;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString();
}

function blankMetric(value?: string) {
  return !value || value === '—' || value.startsWith('$0.00e');
}

/** Fill a token card from the rank row when the lookup did not return market fields. */
export function fillTokenPreviewFromRank(preview: TargetPreview, stats?: RankTokenStats | null): TargetPreview {
  if (!stats) return preview;
  const marketCap = formatCompactUsd(stats.marketCapUsd);
  const liquidity = formatCompactUsd(stats.liquidityUsd);
  const volume = formatCompactUsd(stats.volumeUsd);
  const holders = formatHolderCount(stats.holdersCount);
  const byKey = new Map(preview.metrics.map((metric) => [metric.key, metric]));
  const hasTokenGrid = ['mcap', 'liq', 'vol', 'score', 'holders'].some((key) => byKey.has(key));

  const nextMetrics: PreviewMetric[] = hasTokenGrid
    ? preview.metrics.map((metric) => {
        if (metric.key === 'mcap' && blankMetric(metric.value) && marketCap) {
          return { ...metric, value: marketCap };
        }
        if (metric.key === 'liq' && blankMetric(metric.value) && liquidity) {
          return {
            ...metric,
            value: liquidity,
            tone: (stats.liquidityUsd ?? 0) > 50_000 ? 'ok' : 'warn',
          };
        }
        if ((metric.key === 'vol' || metric.key === 'score') && blankMetric(metric.value) && volume) {
          return { key: 'vol', label: '24h Volume', value: volume };
        }
        if (metric.key === 'holders' && blankMetric(metric.value) && holders) {
          return { ...metric, value: holders };
        }
        return metric;
      })
    : [
        { key: 'mcap', label: 'Market Cap', value: marketCap ?? '—' },
        {
          key: 'liq',
          label: 'Liquidity',
          value: liquidity ?? '—',
          tone: liquidity ? ((stats.liquidityUsd ?? 0) > 50_000 ? 'ok' : 'warn') : 'neutral',
        },
        volume
          ? { key: 'vol', label: '24h Volume', value: volume }
          : { key: 'score', label: 'Safety score', value: '—', tone: 'neutral' as const },
        { key: 'holders', label: 'Holders', value: holders ?? '—' },
      ];

  const security =
    stats.isHoneypot === true
      ? { label: 'Honeypot risk', tone: 'bad' as const, detail: 'Honeypot indicators detected' }
      : stats.isHoneypot === false &&
          (!preview.security || preview.security.label === 'Unchecked' || preview.security.label === 'Live')
        ? { label: 'No major flags', tone: 'ok' as const, detail: 'No honeypot flag' }
        : preview.security;

  return {
    ...preview,
    priceUsd: blankMetric(preview.priceUsd) ? stats.priceUsd || preview.priceUsd : preview.priceUsd,
    change24h: preview.change24h == null ? stats.change24h : preview.change24h,
    metrics: nextMetrics,
    security,
  };
}

function tokensFromHotSearch(data: unknown): TrendingRankItem[] {
  if (Array.isArray(data)) {
    return data.flatMap((bucket) => {
      if (!bucket || typeof bucket !== 'object') return [];
      const tokens = (bucket as { tokens?: TrendingRankItem[] }).tokens;
      return Array.isArray(tokens) ? tokens : [];
    });
  }
  if (!data || typeof data !== 'object') return [];
  const preview = (data as { preview?: unknown }).preview;
  if (typeof preview !== 'string') return [];

  const rows: TrendingRankItem[] = [];
  const re =
    /"address":"(0x[a-fA-F0-9]{40})","name":"((?:\\.|[^"\\])*)","symbol":"((?:\\.|[^"\\])*)","logo":"(https:[^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(preview))) {
    const window = preview.slice(match.index, match.index + 1800);
    const price = grabJsonNumber(window, 'price');
    const change = grabJsonNumber(window, 'price_change_percent');
    const honeypot = window.match(/"is_honeypot":(true|false|1|0)/);
    rows.push({
      address: match[1],
      name: match[2],
      symbol: match[3],
      logo: match[4],
      price,
      price_change_percent: change,
      market_cap: grabJsonNumber(window, 'market_cap'),
      liquidity: grabJsonNumber(window, 'liquidity'),
      volume: grabJsonNumber(window, 'volume_24h') ?? grabJsonNumber(window, 'volume'),
      holder_count: grabJsonNumber(window, 'holder_count'),
      is_honeypot: honeypot ? honeypot[1] === 'true' || honeypot[1] === '1' : undefined,
    });
  }
  return rows;
}

function mapTrendingRows(rows: TrendingRankItem[], chain: string) {
  return rows
    .map((row, index) => {
      const address = (row.address ?? '').trim();
      if (!address) return null;
      const change = row.changePct24h ?? row.changePct ?? row.price_change_percent;
      const symbol = (row.symbol || 'TOKEN').trim() || 'TOKEN';
      const logo = (row.logoUrl || row.logo || '').trim();
      const price = row.priceUsd ?? row.price;
      const honeypot = row.isHoneypot ?? row.is_honeypot;
      return {
        rank: index + 1,
        symbol,
        name: row.name?.trim() || undefined,
        address,
        chainId: row.chainId || chain,
        priceUsd: formatMoverPrice(price),
        change24h: typeof change === 'number' && Number.isFinite(change) ? change : undefined,
        changeLabel: formatMoverChange(change),
        imageUrl: logo || undefined,
        marketCapUsd: positiveRankNumber(row.marketCapUsd ?? row.market_cap),
        liquidityUsd: positiveRankNumber(row.liquidityUsd ?? row.liquidity),
        volumeUsd: positiveRankNumber(row.volumeUsd ?? row.volume),
        holdersCount: positiveRankNumber(row.holdersCount ?? row.holder_count),
        isHoneypot: honeypot === true || honeypot === 1 ? true : honeypot === false || honeypot === 0 ? false : undefined,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .slice(0, 12);
}

/** Live hottest-token rank (activity). Falls back to 24h gainers on the same chain. */
export async function fetchHottestTokens(chain = 'robinhood'): Promise<MarketMoversPayload> {
  const chainName = chainDisplayName(chain);
  const base = apiBaseUrl();

  try {
    const hotResponse = await fetch(
      `${base}/api/v1/market/hot-searches?chain=${encodeURIComponent(chain)}&interval=1h&limit=12`,
      { headers: apiHeaders() },
    );
    if (hotResponse.ok) {
      const hotJson = (await hotResponse.json()) as { data?: { data?: unknown } };
      const items = mapTrendingRows(tokensFromHotSearch(hotJson.data?.data), chain);
      if (items.length) {
        return {
          side: 'gainers',
          chainId: chain,
          chainName,
          title: 'Hottest tokens',
          subtitle: `${chainName} · live`,
          items,
        };
      }
    }
  } catch {
    // try the rank feed next
  }

  for (const interval of ['5m', '1h'] as const) {
    try {
      const response = await fetch(
        `${base}/api/v1/market/trending?chain=${encodeURIComponent(chain)}&interval=${interval}&limit=12`,
        { headers: apiHeaders() },
      );
      if (!response.ok) continue;
      const json = (await response.json()) as {
        success?: boolean;
        data?: { items?: TrendingRankItem[] };
      };
      const rows = json.data?.items ?? [];
      const items = rows
        .map((row, index) => {
          const address = (row.address ?? '').trim();
          if (!address) return null;
          const change = row.changePct24h ?? row.changePct;
          const symbol = (row.symbol || 'TOKEN').trim() || 'TOKEN';
          return {
            rank: index + 1,
            symbol,
            name: row.name?.trim() || undefined,
            address,
            chainId: row.chainId || chain,
            priceUsd: formatMoverPrice(row.priceUsd),
            change24h: typeof change === 'number' && Number.isFinite(change) ? change : undefined,
            changeLabel: formatMoverChange(change),
            imageUrl: row.logoUrl?.trim() || undefined,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (items.length) {
        return {
          side: 'gainers',
          chainId: chain,
          chainName,
          title: 'Hottest tokens',
          subtitle: `${chainName} · ${interval}`,
          items,
        };
      }
    } catch {
      // try the next interval, then gainers
    }
  }

  const movers = await fetchMarketMovers('gainers', chain);
  return {
    ...movers,
    title: 'Hottest tokens',
    subtitle: `${movers.chainName} · 24h`,
  };
}

export async function fetchMarketMovers(
  side: 'gainers' | 'losers',
  chain = 'ethereum',
): Promise<MarketMoversPayload> {
  const base = apiBaseUrl();
  const response = await fetch(
    `${base}/api/v1/market/movers?side=${encodeURIComponent(side)}&chain=${encodeURIComponent(chain)}`,
    { headers: apiHeaders() },
  );
  if (!response.ok) {
    throw new Error(`Movers failed (${response.status})`);
  }
  const json = (await response.json()) as { success: boolean; data: MarketMoversPayload };
  return json.data;
}

export function moversToClassification(
  data: MarketMoversPayload,
  opts?: { hot?: boolean },
): TargetClassification {
  const hot = Boolean(opts?.hot);
  return {
    query: `${data.title} on ${data.chainName}`,
    family: data.chainId === 'solana' ? 'solana' : 'evm',
    kind: 'token',
    mode: 'token',
    chainId: data.chainId,
    chainName: data.chainName,
    confidence: 0.9,
    label: `${data.title} · ${data.chainName}`,
    ambiguous: false,
    candidates: [],
    reasons: [],
    preview: {
      kind: 'movers',
      title: data.title,
      subtitle: data.subtitle,
      chainId: data.chainId,
      chainName: data.chainName,
      confidence: 0.9,
      moversSide: hot ? 'hot' : data.side,
      metrics: [],
      sources: [],
      list: data.items,
      security: {
        label: hot ? 'Live rank' : data.side === 'gainers' ? '24h upside' : '24h downside',
        tone: hot ? 'neutral' : data.side === 'gainers' ? 'ok' : 'warn',
        detail: 'Tap a row to load token preview',
      },
    },
  };
}
