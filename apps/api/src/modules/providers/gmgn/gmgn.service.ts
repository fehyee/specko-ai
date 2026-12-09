import { Injectable } from '@nestjs/common';

import { fromGmgnChain, toGmgnChain } from './gmgn-chains';
import { GmgnGatewayService } from './gmgn-gateway.service';
import { chartCandle, sortCandles, type ChartCandle } from '../chart-ohlcv/chart-candle';

export type GmgnNormalizedHolder = {
  address: string;
  label: string | null;
  balance: number | null;
  balanceUsd: number | null;
  ownershipPct: number | null;
  tags: string[];
  profitUsd: number | null;
  unrealizedProfitUsd: number | null;
};

@Injectable()
export class GmgnService {
  private readonly trendingCache = new Map<
    string,
    { expiresAt: number; value: Awaited<ReturnType<GmgnService['fetchTrendingUncached']>> }
  >();
  private readonly walletTagsCache = new Map<string, { expiresAt: number; value: GmgnWalletTags }>();
  private readonly creatorTrackCache = new Map<
    string,
    { expiresAt: number; value: GmgnCreatorTrack | null }
  >();
  private rateLimitedUntil = 0;

  constructor(private readonly gateway: GmgnGatewayService) {}

  isConfigured() {
    return this.gateway.isConfigured();
  }

  async getTokenTopHolders(input: {
    chain: string;
    tokenAddress: string;
    limit?: number;
    tag?: string;
  }): Promise<{
    ok: boolean;
    error?: string;
    normalized: GmgnNormalizedHolder[];
    raw: unknown;
  }> {
    const chain = toGmgnChain(input.chain);
    if (!chain) {
      return { ok: false, error: `Unsupported chain: ${input.chain}`, normalized: [], raw: null };
    }
    const result = await this.gateway.call('gmgn_token_holders', {
      chain,
      tokenAddress: input.tokenAddress,
      limit: input.limit ?? 25,
      tag: input.tag,
    });
    if (!result.ok) {
      return { ok: false, error: result.error, normalized: [], raw: null };
    }
    const list = extractList(result.data);
    return {
      ok: list.length > 0,
      error: list.length ? undefined : 'empty holders',
      normalized: list.map(normalizeHolder),
      raw: result.data,
    };
  }

  async getTokenTopTraders(input: {
    chain: string;
    tokenAddress: string;
    limit?: number;
    tag?: string;
  }) {
    const chain = toGmgnChain(input.chain);
    if (!chain) {
      return { ok: false as const, error: `Unsupported chain: ${input.chain}`, normalized: [], raw: null };
    }
    const result = await this.gateway.call('gmgn_token_traders', {
      chain,
      tokenAddress: input.tokenAddress,
      limit: input.limit ?? 25,
      tag: input.tag,
    });
    if (!result.ok) {
      return { ok: false as const, error: result.error, normalized: [], raw: null };
    }
    const list = extractList(result.data);
    return {
      ok: list.length > 0,
      error: list.length ? undefined : 'empty traders',
      normalized: list.map(normalizeHolder),
      raw: result.data,
    };
  }

  async getTrending(input: {
    chain: string;
    interval?: string;
    limit?: number;
    orderBy?: string;
    direction?: 'asc' | 'desc';
  }) {
    const chain = toGmgnChain(input.chain);
    if (!chain) {
      return { ok: false as const, error: `Unsupported chain: ${input.chain}`, items: [], raw: null };
    }
    const interval = input.interval ?? '1h';
    const limit = input.limit ?? 25;
    const orderBy = input.orderBy ?? 'swaps';
    const direction = input.direction ?? 'desc';
    const cacheKey = `${chain}|${interval}|${limit}|${orderBy}|${direction}`;
    const cached = this.trendingCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const value = await this.fetchTrendingUncached({ chain, interval, limit, orderBy, direction });
    const ttlMs = value.ok ? 90_000 : /rate.?limit|429|banned/i.test(value.error || '') ? 120_000 : 15_000;
    this.trendingCache.set(cacheKey, { expiresAt: Date.now() + ttlMs, value });
    return value;
  }

  private async fetchTrendingUncached(input: {
    chain: string;
    interval: string;
    limit: number;
    orderBy: string;
    direction: string;
  }) {
    const result = await this.gateway.call('gmgn_market_trending', {
      chain: input.chain,
      interval: input.interval,
      limit: input.limit,
      orderBy: input.orderBy,
      direction: input.direction,
    });
    if (!result.ok) {
      return { ok: false as const, error: result.error, items: [], raw: null };
    }
    const list = extractList(result.data);
    return {
      ok: list.length > 0,
      items: list.map((row) => normalizeRankItem(row, input.chain)),
      raw: result.data,
      error: list.length ? undefined : 'empty rank',
    };
  }

  async getSmartMoneyFeed(input: { chain?: string; limit?: number; side?: string }) {
    const result = await this.gateway.call('gmgn_track_smartmoney', {
      chain: input.chain ?? 'solana',
      limit: input.limit ?? 50,
      side: input.side,
    });
    return result;
  }

  async getKolFeed(input: { chain?: string; limit?: number; side?: string }) {
    return this.gateway.call('gmgn_track_kol', {
      chain: input.chain ?? 'solana',
      limit: input.limit ?? 50,
      side: input.side,
    });
  }

  async findTokenRank(chain: string, address: string): Promise<GmgnRankItem | null> {
    const gmgnChain = toGmgnChain(chain);
    const needle = address.trim().toLowerCase();
    if (!gmgnChain || !needle) return null;

    const [search, trending, hot] = await Promise.all([
      this.gateway.call('gmgn_market_search', { query: address, chain: gmgnChain }),
      this.getTrending({ chain: gmgnChain, interval: '5m', limit: 30 }),
      this.gateway.call('gmgn_market_hot_searches', {
        chain: gmgnChain,
        interval: '1h',
        limit: 20,
      }),
    ]);
    const fromSearch = extractList(search.ok ? search.data : null)
      .map((row) => normalizeRankItem(row, gmgnChain))
      .find((item) => item.address.toLowerCase() === needle);
    if (fromSearch?.priceUsd) return fromSearch;
    const fromTrending = trending.items.find((item) => item.address.toLowerCase() === needle);
    if (fromTrending?.priceUsd) return fromTrending;
    const fromHot = extractList(hot.ok ? hot.data : null)
      .map((row) => normalizeRankItem(row, gmgnChain))
      .find((item) => item.address.toLowerCase() === needle);
    return fromHot ?? fromTrending ?? fromSearch ?? null;
  }

  async getTokenInfo(chain: string, tokenAddress: string) {
    return this.gateway.call('gmgn_token_info', { chain, tokenAddress });
  }

  async getTokenSecurity(chain: string, tokenAddress: string) {
    return this.gateway.call('gmgn_token_security', { chain, tokenAddress });
  }

  async getTokenKline(input: {
    chain: string;
    tokenAddress: string;
    timeframe: string;
    from?: string;
    to?: string;
  }): Promise<ChartCandle[]> {
    const chain = toGmgnChain(input.chain);
    const resolution = GMGN_KLINE_RESOLUTION[input.timeframe];
    const tokenAddress = input.tokenAddress.trim();
    if (!chain || !resolution || !tokenAddress || !this.isConfigured()) return [];
    if (Date.now() < this.rateLimitedUntil) return [];

    const result = await this.gateway.call(
      'gmgn_token_kline',
      {
        chain,
        tokenAddress,
        resolution,
        from: dayUnix(input.from, false),
        to: dayUnix(input.to, true),
      },
      {},
      { clip: false },
    );
    if (!result.ok) {
      if (/rate.?limit|429|banned/i.test(result.error || '')) {
        this.rateLimitedUntil = Date.now() + 120_000;
      }
      return [];
    }
    return sortCandles(parseKlines(result.data));
  }

  async getWalletTags(input: { chain: string; tokenAddress: string }): Promise<GmgnWalletTags | null> {
    const chain = toGmgnChain(input.chain);
    if (!chain || !input.tokenAddress) return null;
    const key = `${chain}|${input.tokenAddress}`;
    const cached = this.walletTagsCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (Date.now() < this.rateLimitedUntil) return null;

    const result = await this.gateway.call('gmgn_token_info', {
      chain,
      tokenAddress: input.tokenAddress,
    });
    if (!result.ok) {
      if (/rate.?limit|429/i.test(result.error || '')) {
        this.rateLimitedUntil = Date.now() + 60_000;
      }
      return null;
    }

    const tags = extractWalletTags(result.data);
    this.walletTagsCache.set(key, { expiresAt: Date.now() + 5 * 60_000, value: tags });
    return tags;
  }

  async getCreatorTrack(input: {
    chain: string;
    creatorAddress: string;
  }): Promise<GmgnCreatorTrack | null> {
    const chain = toGmgnChain(input.chain);
    const creator = input.creatorAddress?.trim();
    if (!chain || !creator) return null;
    const key = `${chain}|${creator}`;
    const cached = this.creatorTrackCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (Date.now() < this.rateLimitedUntil) return null;

    const result = await this.gateway.call('gmgn_wallet_created_tokens', {
      chain,
      walletAddress: creator,
    });
    if (!result.ok) {
      if (/rate.?limit|429/i.test(result.error || '')) {
        this.rateLimitedUntil = Date.now() + 60_000;
      }
      this.creatorTrackCache.set(key, { expiresAt: Date.now() + 120_000, value: null });
      return null;
    }

    const track = normalizeCreatorTrack(result.data);
    this.creatorTrackCache.set(key, { expiresAt: Date.now() + 10 * 60_000, value: track });
    return track;
  }

  /**
   * Fill whale / special-entity counts and developer track for screener rows.
   * Bounded concurrency + caches to stay under GMGN rate limits.
   */
  async enrichScreenerIntel<
    T extends {
      chain: string;
      address: string;
      whaleCount?: number | null;
      specialEntityCount?: number | null;
      smartMoneyCount?: number | null;
      kolCount?: number | null;
      creatorAddress?: string | null;
      creatorClose?: boolean | null;
      rugRatio?: number | null;
      launchpadStatus?: string | null;
      devRecord?: GmgnDevTrackRecord | null;
      devCreatedCount?: number | null;
      devGraduatedCount?: number | null;
      devGraduationRate?: number | null;
      devDumpRate?: number | null;
      devSegmentRug?: number | null;
      devSegmentGraduated?: number | null;
      devSegmentDead?: number | null;
    },
  >(items: T[], options?: { maxTokens?: number; concurrency?: number }): Promise<T[]> {
    if (!items.length || !this.isConfigured()) return items;
    const maxTokens = Math.min(options?.maxTokens ?? 25, items.length);
    const concurrency = Math.max(1, options?.concurrency ?? 2);
    const slice = items.slice(0, maxTokens);

    const tokenJobs = slice.map((row) => async () => {
      const tags = await this.getWalletTags({ chain: row.chain, tokenAddress: row.address });
      if (!tags) return;
      row.whaleCount = tags.whaleCount ?? row.whaleCount ?? null;
      row.specialEntityCount = tags.specialEntityCount ?? row.specialEntityCount ?? null;
      if (row.smartMoneyCount == null) row.smartMoneyCount = tags.smartMoneyCount;
      if (row.kolCount == null) row.kolCount = tags.kolCount;
    });

    const creatorKeys = new Map<string, { chain: string; creator: string; rows: T[] }>();
    for (const row of slice) {
      const creator = row.creatorAddress?.trim();
      if (!creator) {
        applyFallbackDevTrack(row);
        continue;
      }
      const key = `${toGmgnChain(row.chain) || row.chain}|${creator}`;
      const bucket = creatorKeys.get(key) ?? { chain: row.chain, creator, rows: [] };
      bucket.rows.push(row);
      creatorKeys.set(key, bucket);
    }

    const creatorJobs = [...creatorKeys.values()].map((bucket) => async () => {
      const track = await this.getCreatorTrack({
        chain: bucket.chain,
        creatorAddress: bucket.creator,
      });
      for (const row of bucket.rows) {
        if (track) applyCreatorTrack(row, track);
        else applyFallbackDevTrack(row);
      }
    });

    await runPool([...tokenJobs, ...creatorJobs], concurrency);
    // Fill remaining rows without enrichment slots
    for (const row of items.slice(maxTokens)) {
      if (row.devRecord == null) applyFallbackDevTrack(row);
    }
    return items;
  }
}

function extractList(data: unknown): Array<Record<string, unknown>> {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
  }
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    for (const key of ['list', 'holders', 'traders', 'rank', 'tokens', 'items']) {
      const v = obj[key];
      if (Array.isArray(v)) {
        return v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
      }
    }
    // Nested envelopes: { data: { rank: [...] } } or { data: [...] }
    if (obj.data != null) {
      return extractList(obj.data);
    }
  }
  return [];
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

function normalizeHolder(row: Record<string, unknown>): GmgnNormalizedHolder {
  const address = String(row.address ?? row.wallet_address ?? row.account_address ?? '').trim();
  const ownershipRaw = num(row.amount_percentage ?? row.ownership_percentage ?? row.percent);
  const ownershipPct =
    ownershipRaw != null && ownershipRaw <= 1 && ownershipRaw > 0
      ? ownershipRaw * 100
      : ownershipRaw;
  const tagRaw = row.tags ?? row.tag ?? row.wallet_tag;
  const tags = Array.isArray(tagRaw)
    ? tagRaw.map(String)
    : typeof tagRaw === 'string' && tagRaw
      ? [tagRaw]
      : [];
  const nameTag = row.name_tag ?? row.addr_type_name ?? row.maker_name;
  if (typeof nameTag === 'string' && nameTag.trim()) tags.unshift(nameTag.trim());

  return {
    address,
    label: tags.length ? tags.join(', ') : null,
    balance: num(row.balance ?? row.amount_cur ?? row.amount ?? row.token_amount),
    balanceUsd: num(row.usd_value ?? row.balance_usd ?? row.value_usd),
    ownershipPct,
    tags,
    profitUsd: num(row.profit ?? row.realized_profit),
    unrealizedProfitUsd: num(row.unrealized_profit),
  };
}

export type GmgnRankItem = {
  address: string;
  symbol: string | null;
  name: string | null;
  logoUrl: string | null;
  chainId: string;
  exchange: string | null;
  launchpad: string | null;
  priceUsd: number | null;
  /** Price change % for the queried interval (already percent, not fraction). */
  changePct: number | null;
  changePct1m: number | null;
  changePct5m: number | null;
  changePct1h: number | null;
  changePct6h: number | null;
  changePct24h: number | null;
  volumeUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  swaps: number | null;
  buys: number | null;
  sells: number | null;
  holdersCount: number | null;
  smartMoneyCount: number | null;
  kolCount: number | null;
  whaleCount: number | null;
  specialEntityCount: number | null;
  bluechipOwnerPct: number | null;
  openTimestamp: number | null;
  hotLevel: number | null;
  isHoneypot: boolean | null;
  isWashTrading: boolean | null;
  rugRatio: number | null;
  renounced: boolean | null;
  top10HolderRate: number | null;
  creatorAddress: string | null;
  creatorTokenStatus: string | null;
  creatorClose: boolean | null;
  launchpadStatus: string | null;
  bundlerRate: number | null;
};

export type GmgnDevTrackRecord = 'clean' | 'mixed' | 'serial' | 'fresh';

export type GmgnCreatorTrack = {
  record: GmgnDevTrackRecord;
  createdCount: number;
  graduatedCount: number;
  graduationRate: number;
  dumpRate: number;
  /** Segment bar shares (sum ≈ 1). */
  segmentRug: number;
  segmentGraduated: number;
  segmentDead: number;
};

export type GmgnWalletTags = {
  whaleCount: number | null;
  smartMoneyCount: number | null;
  kolCount: number | null;
  specialEntityCount: number | null;
};

function flag01(v: unknown): boolean | null {
  if (v === true || v === 1 || v === '1' || v === 'yes' || v === 'true') return true;
  if (v === false || v === 0 || v === '0' || v === 'no' || v === 'false') return false;
  if (v == null || v === '') return null;
  return null;
}

function normalizeRankItem(row: Record<string, unknown>, gmgnChain: string): GmgnRankItem {
  const intervalChange = num(
    row.price_change_percent ??
      row.change ??
      row.price_change_percent1h ??
      row.price_change_percent24h,
  );
  const change6h = num(row.price_change_percent6h ?? row.price_change_percent_6h);
  const change24h = num(row.price_change_percent24h ?? row.price_change_percent_24h);
  const logo = String(row.logo ?? row.logo_url ?? row.image ?? '').trim();

  return {
    address: String(row.address ?? row.token_address ?? '').trim(),
    symbol: String(row.symbol ?? row.ticker ?? '').trim() || null,
    name: String(row.name ?? '').trim() || null,
    logoUrl: logo || null,
    chainId: fromGmgnChain(String(row.chain ?? gmgnChain)),
    exchange: String(row.exchange ?? row.pool_type_str ?? '').trim() || null,
    launchpad: String(row.launchpad_platform ?? row.launchpad ?? '').trim() || null,
    priceUsd: num(row.price ?? row.price_usd),
    changePct: intervalChange,
    changePct1m: num(row.price_change_percent1m),
    changePct5m: num(row.price_change_percent5m),
    changePct1h: num(row.price_change_percent1h),
    changePct6h: change6h,
    changePct24h: change24h,
    volumeUsd: num(row.volume ?? row.volume_usd),
    liquidityUsd: num(row.liquidity ?? row.liquidity_usd),
    marketCapUsd: num(row.market_cap ?? row.marketcap ?? row.fdv),
    swaps: num(row.swaps),
    buys: num(row.buys),
    sells: num(row.sells),
    holdersCount: num(row.holder_count ?? row.holders),
    smartMoneyCount: num(row.smart_degen_count),
    kolCount: num(row.renowned_count),
    whaleCount: num(row.whale_count ?? row.whale_wallets),
    specialEntityCount: num(row.top_wallets ?? row.bluechip_owner_count),
    bluechipOwnerPct: num(row.bluechip_owner_percentage),
    openTimestamp: num(row.open_timestamp ?? row.creation_timestamp ?? row.pool_creation_timestamp),
    hotLevel: num(row.hot_level),
    isHoneypot: flag01(row.is_honeypot),
    isWashTrading: flag01(row.is_wash_trading ?? row.wash_trading),
    rugRatio: num(row.rug_ratio),
    renounced: flag01(row.is_renounced ?? row.renounced_mint),
    top10HolderRate: num(row.top_10_holder_rate),
    creatorAddress: String(row.creator ?? row.creator_address ?? '').trim() || null,
    creatorTokenStatus: String(row.creator_token_status ?? '').trim() || null,
    creatorClose:
      flag01(row.creator_close) ??
      (String(row.creator_token_status ?? '') === 'creator_close' ? true : null),
    launchpadStatus:
      row.launchpad_status != null && row.launchpad_status !== ''
        ? String(row.launchpad_status)
        : null,
    bundlerRate: num(row.bundler_rate),
  };
}

function extractWalletTags(data: unknown): GmgnWalletTags {
  const root = unwrapData(data);
  const tags =
    (root?.wallet_tags_stat as Record<string, unknown> | undefined) ??
    (root?.stat as Record<string, unknown> | undefined)?.wallet_tags_stat;
  const obj = tags && typeof tags === 'object' ? (tags as Record<string, unknown>) : {};
  const whale = num(obj.whale_wallets ?? obj.whale_count);
  const smart = num(obj.smart_wallets ?? obj.smart_degen_count);
  const kol = num(obj.renowned_wallets ?? obj.renowned_count);
  const special = num(obj.top_wallets ?? obj.bluechip_wallets ?? obj.bluechip_owner_count);
  return {
    whaleCount: whale,
    smartMoneyCount: smart,
    kolCount: kol,
    specialEntityCount: special,
  };
}

function normalizeCreatorTrack(data: unknown): GmgnCreatorTrack | null {
  const root = unwrapData(data);
  if (!root) return null;
  const inner = num(root.inner_count) ?? 0;
  const open = num(root.open_count) ?? 0;
  const createdCount = inner + open;
  const graduationRate =
    num(root.open_ratio) ?? (createdCount > 0 ? open / createdCount : 0);
  const tokens = Array.isArray(root.tokens) ? root.tokens : [];
  let dumpSample = 0;
  let dumpHits = 0;
  for (const raw of tokens) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    const ath = num(t.token_ath_mc ?? t.ath_mc ?? t.market_cap);
    const isOpen = t.is_open === true || t.is_open === 1 || t.is_open === '1';
    dumpSample += 1;
    if (!isOpen && ath != null && ath < 10_000) dumpHits += 1;
  }
  const dumpRate =
    dumpSample > 0 ? dumpHits / dumpSample : Math.max(0, Math.min(1, 1 - graduationRate));

  let record: GmgnDevTrackRecord = 'mixed';
  if (createdCount <= 1) record = 'fresh';
  else if (dumpRate > 0.7) record = 'serial';
  else if (graduationRate >= 0.5 && dumpRate <= 0.05) record = 'clean';
  else record = 'mixed';

  const segmentGraduated = clamp01(graduationRate);
  const segmentRug = clamp01(dumpRate * (1 - segmentGraduated * 0.35));
  const segmentDead = clamp01(1 - segmentGraduated - segmentRug);

  return {
    record,
    createdCount,
    graduatedCount: open,
    graduationRate: clamp01(graduationRate),
    dumpRate: clamp01(dumpRate),
    segmentRug,
    segmentGraduated,
    segmentDead,
  };
}

function applyCreatorTrack<
  T extends {
    devRecord?: GmgnDevTrackRecord | null;
    devCreatedCount?: number | null;
    devGraduatedCount?: number | null;
    devGraduationRate?: number | null;
    devDumpRate?: number | null;
    devSegmentRug?: number | null;
    devSegmentGraduated?: number | null;
    devSegmentDead?: number | null;
  },
>(row: T, track: GmgnCreatorTrack) {
  row.devRecord = track.record;
  row.devCreatedCount = track.createdCount;
  row.devGraduatedCount = track.graduatedCount;
  row.devGraduationRate = track.graduationRate;
  row.devDumpRate = track.dumpRate;
  row.devSegmentRug = track.segmentRug;
  row.devSegmentGraduated = track.segmentGraduated;
  row.devSegmentDead = track.segmentDead;
}

function applyFallbackDevTrack<
  T extends {
    creatorAddress?: string | null;
    creatorClose?: boolean | null;
    rugRatio?: number | null;
    launchpadStatus?: string | null;
    devRecord?: GmgnDevTrackRecord | null;
    devSegmentRug?: number | null;
    devSegmentGraduated?: number | null;
    devSegmentDead?: number | null;
  },
>(row: T) {
  if (row.devRecord != null) return;
  const rug = clamp01(row.rugRatio ?? 0);
  const migrated =
    row.launchpadStatus === '1' ||
    row.launchpadStatus === '2' ||
    row.creatorClose === true;
  if (!row.creatorAddress) {
    row.devRecord = 'fresh';
  } else if (rug > 0.7) {
    row.devRecord = 'serial';
  } else if (rug < 0.15 && migrated) {
    row.devRecord = 'clean';
  } else {
    row.devRecord = 'mixed';
  }
  const green = migrated ? clamp01((1 - rug) * 0.65) : 0;
  const red = rug;
  const gray = clamp01(1 - green - red);
  row.devSegmentRug = red;
  row.devSegmentGraduated = green;
  row.devSegmentDead = gray;
}

function unwrapData(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object') return null;
  let cur = data as Record<string, unknown>;
  // Unwrap nested { data: { ... } } envelopes from GMGN.
  for (let i = 0; i < 3; i++) {
    if (cur.data && typeof cur.data === 'object' && !Array.isArray(cur.data)) {
      cur = cur.data as Record<string, unknown>;
      continue;
    }
    break;
  }
  return cur;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

async function runPool(jobs: Array<() => Promise<void>>, concurrency: number) {
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    while (i < jobs.length) {
      const job = jobs[i++]!;
      await job();
    }
  });
  await Promise.all(workers);
}

const GMGN_KLINE_RESOLUTION: Record<string, string> = {
  '30s': '30s',
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
};

function dayUnix(day: string | undefined, end: boolean): number | undefined {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const ms = Date.parse(end ? `${day}T23:59:59Z` : `${day}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined;
}

function parseKlines(data: unknown): ChartCandle[] {
  const rows = klineRows(data);
  return rows
    .map((row) => {
      if (Array.isArray(row)) {
        const nums = row.map((value) => Number(value));
        if (nums.length < 5) return null;
        const [time, open, second, third, fourth, volume] = nums;
        return (
          chartCandle(time, open, second, third, fourth, volume) ??
          chartCandle(time, open, third, fourth, second, volume)
        );
      }
      if (!row || typeof row !== 'object') return null;
      const obj = row as Record<string, unknown>;
      const time = Number(obj.time ?? obj.t ?? obj.timestamp);
      const open = Number(obj.open ?? obj.o);
      const high = Number(obj.high ?? obj.h);
      const low = Number(obj.low ?? obj.l);
      const close = Number(obj.close ?? obj.c);
      const volume = Number(obj.volume ?? obj.v ?? obj.amount);
      return chartCandle(time, open, high, low, close, volume);
    })
    .filter((row): row is ChartCandle => row != null);
}

function klineRows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  for (const key of ['list', 'klines', 'kline', 'items', 'data']) {
    const nested = obj[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === 'object') {
      const inner = klineRows(nested);
      if (inner.length) return inner;
    }
  }
  return [];
}
