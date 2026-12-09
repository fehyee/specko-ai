export type PulseKind = 'wallet' | 'token';

export type PulseItem = {
  id: string;
  kind: PulseKind;
  label: string;
  tag: string;
  meta?: string;
  href: string;
  /** Token contract / mint when kind === 'token' */
  tokenAddress?: string;
  /** Display name (token or entity) */
  name?: string;
  /** Token icon URL */
  imageUrl?: string;
  /** Exchange / venue logo under /brand/exchanges */
  exchangeLogoUrl?: string;
  /** Chain id e.g. solana, ethereum */
  chainId?: string;
  /** Chain logo URL */
  chainLogoUrl?: string;
  /** 24h price change percent (e.g. -1.27) */
  change24h?: number;
};

export type MarketPulse = {
  smartMoney: PulseItem[];
  special: PulseItem[];
  hotTokens: PulseItem[];
  fetchedAt: string;
  sources: string[];
};

function shortAddr(value: string) {
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function formatUsd(value: number) {
  if (!Number.isFinite(value)) return undefined;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function chainLogoUrl(chainId: string) {
  if (chainId === 'robinhood') return '/chains/rh.png';
  return `https://dd.dexscreener.com/ds-data/chains/${chainId}.png`;
}

/** Map venue names → `/brand/exchanges/*.SVG` (filenames are UPPERCASE). */
const EXCHANGE_LOGO_KEYS: Array<{ match: RegExp; file: string }> = [
  { match: /\bbinance\b/i, file: 'BINANCE.SVG' },
  { match: /\bcoinbase\b/i, file: 'COINBASE.SVG' },
  { match: /\bkraken\b/i, file: 'KRAKEN.SVG' },
  { match: /\bokx\b/i, file: 'OKX.SVG' },
  { match: /\bbybit\b/i, file: 'BYBIT.SVG' },
  { match: /\bkucoin\b/i, file: 'KUCOIN.SVG' },
  { match: /\bupbit\b/i, file: 'UPBIT.SVG' },
  { match: /\bbitfinex\b/i, file: 'BITFINEX.SVG' },
  { match: /\bgemini\b/i, file: 'GEMINI.SVG' },
  { match: /\bhuobi\b|\bhtx\b/i, file: 'HUOBI.SVG' },
  { match: /\bgate\.?io\b/i, file: 'GATE.IO.SVG' },
  { match: /\bmexc\b/i, file: 'MEXC.SVG' },
  { match: /\bbitget\b/i, file: 'BITGET.SVG' },
  { match: /\bbitstamp\b/i, file: 'BITSTAMP.SVG' },
  { match: /\bpoloniex\b/i, file: 'POLONIEX.SVG' },
  { match: /\bwhitebit\b/i, file: 'WHITEBIT.SVG' },
  { match: /\bphemex\b/i, file: 'PHEMEX.SVG' },
  { match: /\bcrypto\.com\b/i, file: 'CRYPTO.COM.SVG' },
  { match: /\buniswap\b/i, file: 'UNISWAP.SVG' },
  { match: /\bsushiswap\b|\bsushi\b/i, file: 'SUSHISWAP.SVG' },
  { match: /\bpancake/i, file: 'PANCAKESWAP.SVG' },
  { match: /\bcurve\b/i, file: 'CURVE.SVG' },
  { match: /\borca\b/i, file: 'ORCA.SVG' },
  { match: /\bjupiter\b|\bjup\b/i, file: 'JUPIER.SVG' },
  { match: /\b1inch\b/i, file: '1INCH.SVG' },
  { match: /\bbalancer\b/i, file: 'BALANCER.SVG' },
  { match: /\bgmx\b/i, file: 'GMX.SVG' },
  { match: /\bdydx\b/i, file: 'DYDX.SVG' },
  { match: /\bopensea\b/i, file: 'OPENSEA.SVG' },
];

export function exchangeLogoUrl(...hints: Array<string | undefined>) {
  const haystack = hints.filter(Boolean).join(' ');
  if (!haystack) return undefined;
  const hit = EXCHANGE_LOGO_KEYS.find((row) => row.match.test(haystack));
  return hit ? `/brand/exchanges/${hit.file}` : undefined;
}

function withExchangeLogo(item: PulseItem): PulseItem {
  if (item.exchangeLogoUrl) return item;
  const logo = exchangeLogoUrl(item.meta, item.label, item.tag, item.name);
  return logo ? { ...item, exchangeLogoUrl: logo } : item;
}

/** Curated exemplars — used when live wallet APIs are unavailable. */
export const FALLBACK_SMART_MONEY: PulseItem[] = [
  {
    id: 'sm-jup',
    kind: 'token',
    label: 'JUP',
    tag: 'SM HOLD',
    meta: '$3.5M',
    tokenAddress: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    href: '/app?q=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  },
  {
    id: 'sm-render',
    kind: 'token',
    label: 'RENDER',
    tag: 'SM HOLD',
    meta: '$3.1M',
    tokenAddress: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
    href: '/app?q=rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  },
  {
    id: 'sm-pengu',
    kind: 'token',
    label: 'PENGU',
    tag: 'FUND',
    meta: '$1.3M',
    tokenAddress: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
    href: '/app?q=2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
  },
  {
    id: 'sm-fart',
    kind: 'token',
    label: 'FARTCOIN',
    tag: '90D SM',
    meta: '$1.0M',
    tokenAddress: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
    href: '/app?q=9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
  },
  {
    id: 'sm-pump',
    kind: 'token',
    label: 'PUMP',
    tag: 'SM HOLD',
    meta: '$231K',
    tokenAddress: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
    href: '/app?q=pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
  },
  {
    id: 'sm-orca',
    kind: 'token',
    label: 'ORCA',
    tag: 'SM HOLD',
    meta: '$1.0M',
    tokenAddress: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
    href: '/app?q=orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
  },
  {
    id: 'sm-geod',
    kind: 'token',
    label: 'GEOD',
    tag: 'SM HOLD',
    meta: '$10.9M',
    tokenAddress: '7JA5eZdCzztSfQbJvS8aVVxMFfd81Rs9VvwnocV1mKHu',
    href: '/app?q=7JA5eZdCzztSfQbJvS8aVVxMFfd81Rs9VvwnocV1mKHu',
  },
  {
    id: 'sm-cards',
    kind: 'token',
    label: 'CARDS',
    tag: 'SM HOLD',
    meta: '$1.7M',
    tokenAddress: 'CARDSccUMFKoPRZxt5vt3ksUbxEFEcnZ3H2pd3dKxYjp',
    href: '/app?q=CARDSccUMFKoPRZxt5vt3ksUbxEFEcnZ3H2pd3dKxYjp',
  },
];

export const FALLBACK_SPECIAL: PulseItem[] = [
  {
    id: 'sp-vitalik',
    kind: 'wallet',
    label: shortAddr('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'),
    tag: 'ENTITY',
    meta: 'vitalik.eth',
    href: '/app?q=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  },
  {
    id: 'sp-binance',
    kind: 'wallet',
    label: shortAddr('0x28C6c06298d514Db089934071355E5743bf21d60'),
    tag: 'CEX',
    meta: 'Binance 14',
    href: '/app?q=0x28C6c06298d514Db089934071355E5743bf21d60',
  },
  {
    id: 'sp-upbit',
    kind: 'wallet',
    label: 'hacker-upbit-2019',
    tag: 'HACK',
    meta: '747 addrs',
    href: '/app/investigations',
  },
  {
    id: 'sp-bitfinex',
    kind: 'wallet',
    label: 'hacker-bitfinex-2016',
    tag: 'HACK',
    meta: '134 addrs',
    href: '/app/investigations',
  },
  {
    id: 'sp-parity',
    kind: 'wallet',
    label: 'parity-multisig',
    tag: 'HACK',
    meta: '153 addrs',
    href: '/app/investigations',
  },
  {
    id: 'sp-usdt',
    kind: 'wallet',
    label: shortAddr('0xdAC17F958D2ee523a2206206994597C13D831ec7'),
    tag: 'CONTRACT',
    meta: 'USDT',
    href: '/app?q=0xdAC17F958D2ee523a2206206994597C13D831ec7',
  },
  {
    id: 'sp-vines',
    kind: 'wallet',
    label: shortAddr('vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg'),
    tag: 'SOL',
    meta: 'sample',
    href: '/app?q=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
  },
  {
    id: 'sp-binance-dep',
    kind: 'wallet',
    label: 'binance-deposit',
    tag: 'CEX',
    meta: '17M labeled',
    href: '/app/investigations',
  },
];

export const FALLBACK_HOT: PulseItem[] = [
  {
    id: 'hot-wsol',
    kind: 'token',
    label: 'WSOL',
    tag: 'SOL',
    meta: 'vol',
    tokenAddress: 'So11111111111111111111111111111111111111112',
    href: '/app?q=So11111111111111111111111111111111111111112',
  },
  {
    id: 'hot-usdc',
    kind: 'token',
    label: 'USDC',
    tag: 'SOL',
    meta: 'vol',
    tokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    href: '/app?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  },
];

type BitqueryTradeRow = {
  Trade?: {
    Currency?: { Symbol?: string; MintAddress?: string; Name?: string };
  };
  Trade_Side_AmountInUSD_sum?: string;
};

type DexBoost = {
  chainId?: string;
  tokenAddress?: string;
  description?: string;
  url?: string;
};

async function fetchBitqueryHotTokens(apiKey: string): Promise<PulseItem[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const query = `{
    Solana {
      DEXTradeByTokens(
        limit: { count: 20 }
        orderBy: { descendingByField: "Trade_Side_AmountInUSD_sum" }
        where: { Block: { Time: { since: "${since}" } } }
      ) {
        Trade { Currency { Symbol MintAddress Name } }
        Trade_Side_AmountInUSD_sum: sum(of: Trade_Side_AmountInUSD)
      }
    }
  }`;

  const response = await fetch('https://streaming.bitquery.io/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
    next: { revalidate: 90 },
  });

  if (!response.ok) return [];

  const json = (await response.json()) as {
    data?: { Solana?: { DEXTradeByTokens?: BitqueryTradeRow[] } };
  };

  const rows = json.data?.Solana?.DEXTradeByTokens ?? [];
  const skip = new Set(['WSOL', 'USDC', 'USDT', 'SOL', 'USD1']);
  const seen = new Set<string>();
  const items: PulseItem[] = [];

  for (const row of rows) {
    const symbol = row.Trade?.Currency?.Symbol?.trim();
    const mint = row.Trade?.Currency?.MintAddress?.trim();
    if (!symbol || !mint || skip.has(symbol.toUpperCase()) || seen.has(mint)) continue;
    seen.add(mint);
    const vol = Number(row.Trade_Side_AmountInUSD_sum ?? 0);
    const name = row.Trade?.Currency?.Name?.trim();
    items.push({
      id: `bq-${mint}`,
      kind: 'token',
      label: symbol.toUpperCase(),
      name: name || symbol,
      tag: 'HOT',
      meta: formatUsd(vol),
      tokenAddress: mint,
      chainId: 'solana',
      chainLogoUrl: chainLogoUrl('solana'),
      href: `/app?q=${mint}`,
    });
    if (items.length >= 16) break;
  }

  return items;
}

async function fetchDexScreenerHot(): Promise<PulseItem[]> {
  const response = await fetch('https://api.dexscreener.com/token-boosts/top/v1', {
    next: { revalidate: 90 },
  });
  if (!response.ok) return [];
  const rows = (await response.json()) as DexBoost[];
  const seen = new Set<string>();
  const items: PulseItem[] = [];

  for (const row of rows) {
    const addr = row.tokenAddress?.trim();
    const chain = row.chainId?.trim() || 'chain';
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    items.push({
      id: `dex-${chain}-${addr}`,
      kind: 'token',
      label: shortAddr(addr),
      tag: 'HOT',
      meta: 'boost',
      tokenAddress: addr,
      chainId: chain,
      chainLogoUrl: chainLogoUrl(chain),
      href: `/app?q=${addr}`,
    });
    if (items.length >= 12) break;
  }

  return items;
}

async function fetchActiveSolanaSigners(apiKey: string): Promise<PulseItem[]> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const query = `{
    Solana {
      DEXTrades(
        limit: { count: 40 }
        orderBy: { descending: Block_Time }
        where: { Block: { Time: { since: "${since}" } } }
      ) {
        Transaction { Signer }
        Trade {
          Buy { AmountInUSD Currency { Symbol } }
          Sell { Currency { Symbol } }
        }
      }
    }
  }`;

  const response = await fetch('https://streaming.bitquery.io/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
    next: { revalidate: 90 },
  });

  if (!response.ok) return [];

  const json = (await response.json()) as {
    data?: {
      Solana?: {
        DEXTrades?: Array<{
          Transaction?: { Signer?: string };
          Trade?: {
            Buy?: { AmountInUSD?: number | string; Currency?: { Symbol?: string } };
            Sell?: { Currency?: { Symbol?: string } };
          };
        }>;
      };
    };
  };

  const rows = json.data?.Solana?.DEXTrades ?? [];
  const seen = new Set<string>();
  const items: PulseItem[] = [];

  for (const row of rows) {
    const signer = row.Transaction?.Signer?.trim();
    if (!signer || seen.has(signer)) continue;
    seen.add(signer);
    const usd = Number(row.Trade?.Buy?.AmountInUSD ?? 0);
    const sym = row.Trade?.Buy?.Currency?.Symbol || row.Trade?.Sell?.Currency?.Symbol;
    items.push({
      id: `flow-${signer}`,
      kind: 'wallet',
      label: shortAddr(signer),
      tag: 'FLOW',
      meta: sym ? `${sym}${usd ? ` · ${formatUsd(usd)}` : ''}` : formatUsd(usd),
      href: `/app?q=${signer}`,
    });
    if (items.length >= 18) break;
  }

  return items;
}

type DexPair = {
  chainId?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
  info?: { imageUrl?: string };
};

type DexEnrichment = {
  change24h?: number;
  name?: string;
  symbol?: string;
  imageUrl?: string;
  chainId?: string;
  liq: number;
};

/** Attach DexScreener name, image, chain, and 24h % to token pulse items. */
async function enrichTokensFromDexScreener(items: PulseItem[]): Promise<PulseItem[]> {
  const tokens = items.filter((item) => item.kind === 'token' && item.tokenAddress);
  if (!tokens.length) return items;

  const addresses = [...new Set(tokens.map((item) => item.tokenAddress!))];
  const bestByAddress = new Map<string, DexEnrichment>();

  for (let i = 0; i < addresses.length; i += 20) {
    const chunk = addresses.slice(i, i + 20);
    try {
      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${chunk.join(',')}`, {
        next: { revalidate: 90 },
      });
      if (!response.ok) continue;
      const json = (await response.json()) as { pairs?: DexPair[] | null };
      const pairs = json.pairs ?? [];

      for (const pair of pairs) {
        const addr = pair.baseToken?.address;
        if (!addr) continue;
        const liq = pair.liquidity?.usd ?? 0;
        const prev = bestByAddress.get(addr) ?? bestByAddress.get(addr.toLowerCase());
        if (prev && liq < prev.liq) continue;

        const enrichment: DexEnrichment = {
          change24h:
            typeof pair.priceChange?.h24 === 'number' && Number.isFinite(pair.priceChange.h24)
              ? pair.priceChange.h24
              : prev?.change24h,
          name: pair.baseToken?.name?.trim() || prev?.name,
          symbol: pair.baseToken?.symbol?.trim() || prev?.symbol,
          imageUrl: pair.info?.imageUrl || prev?.imageUrl,
          chainId: pair.chainId || prev?.chainId,
          liq,
        };

        bestByAddress.set(addr, enrichment);
        bestByAddress.set(addr.toLowerCase(), enrichment);
      }
    } catch {
      // keep going with whatever we have
    }
  }

  return items.map((item) => {
    if (item.kind !== 'token' || !item.tokenAddress) return item;
    const enrichment =
      bestByAddress.get(item.tokenAddress) ?? bestByAddress.get(item.tokenAddress.toLowerCase());
    if (!enrichment) return item;

    const chainId = enrichment.chainId || item.chainId;
    const symbol = enrichment.symbol?.toUpperCase();
    const name = enrichment.name || item.name || symbol || item.label;

    return {
      ...item,
      label: symbol || item.label,
      name,
      imageUrl: enrichment.imageUrl || item.imageUrl,
      chainId,
      chainLogoUrl: chainId ? chainLogoUrl(chainId) : item.chainLogoUrl,
      change24h: enrichment.change24h ?? item.change24h,
    };
  });
}

type TrendingRankItem = {
  address?: string;
  symbol?: string | null;
  name?: string | null;
  logoUrl?: string | null;
  logo?: string | null;
  priceUsd?: number | null;
  changePct?: number | null;
  changePct24h?: number | null;
  price_change_percent?: number | null;
  volumeUsd?: number | null;
  volume?: number | null;
};

/** Hottest tokens on Robinhood (1h activity rank), with logos when the feed provides them. */
async function fetchRobinhoodHottest(): Promise<PulseItem[]> {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = (configured || 'http://localhost:4000').replace(/\/$/, '');
  const headers = { 'ngrok-skip-browser-warning': '1' };
  const hotResponse = await fetch(
    `${base}/api/v1/market/hot-searches?chain=robinhood&interval=1h&limit=16`,
    { headers, cache: 'no-store' },
  );
  if (hotResponse.ok) {
    const hotJson = (await hotResponse.json()) as { data?: { data?: unknown } };
    const hotItems = rankRowsToPulse(tokensFromHotSearch(hotJson.data?.data));
    if (hotItems.length) return hotItems;
  }

  const items: PulseItem[] = [];
  for (const interval of ['5m', '1h'] as const) {
    const response = await fetch(
      `${base}/api/v1/market/trending?chain=robinhood&interval=${interval}&limit=16`,
      { headers, cache: 'no-store' },
    );
    if (!response.ok) continue;
    const json = (await response.json()) as {
      data?: { items?: TrendingRankItem[] };
    };
    for (const row of json.data?.items ?? []) {
      const address = row.address?.trim();
      const symbol = row.symbol?.trim();
      if (!address || !symbol) continue;
      const change = row.changePct24h ?? row.changePct;
      const name = row.name?.trim();
      items.push({
        id: `rh-hot-${address.toLowerCase()}`,
        kind: 'token',
        label: symbol.toUpperCase(),
        name: name || symbol,
        tag: 'HOT',
        meta: formatUsd(Number(row.volumeUsd ?? 0)),
        tokenAddress: address,
        imageUrl: row.logoUrl?.trim() || undefined,
        chainId: 'robinhood',
        chainLogoUrl: chainLogoUrl('robinhood'),
        change24h: typeof change === 'number' && Number.isFinite(change) ? change : undefined,
        href: `/app?q=${encodeURIComponent(`${address} on robinhood`)}`,
      });
    }
    if (items.length) return items;
  }

  return items;
}

/** Hot-search payloads are clipped above ~28kb. Tokens still start with address, name, symbol, logo. */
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
    const window = preview.slice(match.index, match.index + 900);
    const price = window.match(/"price":(-?\d+(?:\.\d+)?)/);
    const change = window.match(/"price_change_percent":(-?\d+(?:\.\d+)?)/);
    const volume = window.match(/"volume":(-?\d+(?:\.\d+)?)/);
    rows.push({
      address: match[1],
      name: match[2],
      symbol: match[3],
      logo: match[4],
      priceUsd: price ? Number(price[1]) : undefined,
      price_change_percent: change ? Number(change[1]) : undefined,
      volume: volume ? Number(volume[1]) : undefined,
    });
  }
  return rows;
}

function rankRowsToPulse(rows: TrendingRankItem[]): PulseItem[] {
  const items: PulseItem[] = [];
  for (const row of rows) {
    const address = row.address?.trim();
    const symbol = (row.symbol || '').trim();
    if (!address || !symbol) continue;
    const change = row.changePct24h ?? row.changePct ?? row.price_change_percent;
    const name = row.name?.trim();
    const logo = (row.logoUrl || row.logo || '').trim();
    items.push({
      id: `rh-hot-${address.toLowerCase()}`,
      kind: 'token',
      label: symbol.toUpperCase(),
      name: name || symbol,
      tag: 'HOT',
      meta: formatUsd(Number(row.volumeUsd ?? row.volume ?? 0)),
      tokenAddress: address,
      imageUrl: logo || undefined,
      chainId: 'robinhood',
      chainLogoUrl: chainLogoUrl('robinhood'),
      change24h: typeof change === 'number' && Number.isFinite(change) ? change : undefined,
      href: `/app?q=${encodeURIComponent(`${address} on robinhood`)}`,
    });
    if (items.length >= 16) break;
  }
  return items;
}

export async function getMarketPulse(): Promise<MarketPulse> {
  const bitqueryKey = process.env.BITQUERY_API_KEY?.trim() ?? '';
  const sources: string[] = [];

  const [bitqueryHot, dexHot, flowWallets, robinhoodHot] = await Promise.all([
    bitqueryKey
      ? fetchBitqueryHotTokens(bitqueryKey).catch(() => [] as PulseItem[])
      : Promise.resolve([] as PulseItem[]),
    fetchDexScreenerHot().catch(() => [] as PulseItem[]),
    bitqueryKey
      ? fetchActiveSolanaSigners(bitqueryKey).catch(() => [] as PulseItem[])
      : Promise.resolve([] as PulseItem[]),
    fetchRobinhoodHottest().catch(() => [] as PulseItem[]),
  ]);

  if (bitqueryHot.length) sources.push('bitquery');
  if (dexHot.length) sources.push('dexscreener');
  if (flowWallets.length) sources.push('bitquery-flow');
  if (robinhoodHot.length) sources.push('robinhood-hot');

  const hotMerged = [...bitqueryHot, ...dexHot].filter((item, index, arr) => {
    return arr.findIndex((x) => x.label === item.label && x.tag === item.tag) === index;
  });

  const smartMoneyBase = [
    ...FALLBACK_SMART_MONEY,
    ...flowWallets.map((item) => ({ ...item, tag: 'LIVE' as string })),
  ].slice(0, 20);

  const hotFallback =
    hotMerged.length >= 6 ? hotMerged.slice(0, 20) : [...hotMerged, ...FALLBACK_HOT].slice(0, 20);
  const hotBase = robinhoodHot.length ? robinhoodHot.slice(0, 20) : hotFallback;

  const [smartMoney, hotEnriched] = await Promise.all([
    enrichTokensFromDexScreener(smartMoneyBase),
    enrichTokensFromDexScreener(hotBase),
  ]);

  const hotTokens = hotEnriched.map((item, index) => {
    const base = hotBase[index];
    if (base?.chainId !== 'robinhood') return item;
    return {
      ...item,
      label: base.label,
      name: base.name || item.name,
      chainId: 'robinhood',
      chainLogoUrl: base.chainLogoUrl,
      imageUrl: base.imageUrl || item.imageUrl,
      tokenAddress: base.tokenAddress,
      change24h: item.change24h ?? base.change24h,
    };
  });

  if (
    smartMoney.some((item) => typeof item.change24h === 'number') ||
    hotTokens.some((item) => typeof item.change24h === 'number' || item.chainLogoUrl || item.name)
  ) {
    sources.push('dexscreener-meta');
  }

  return {
    smartMoney: smartMoney.length ? smartMoney : FALLBACK_SMART_MONEY,
    special: FALLBACK_SPECIAL.map(withExchangeLogo),
    hotTokens,
    fetchedAt: new Date().toISOString(),
    sources: sources.length ? sources : ['fallback'],
  };
}
