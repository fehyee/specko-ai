import { Injectable, Logger } from '@nestjs/common';

import { CacheKeys, CacheService, CacheTtl } from '../cache/cache.service';
import { MarketService } from '../market/market.service';
import type { CoingeckoCoinDetail } from '../providers/coingecko/coingecko.service';
import { CoingeckoService } from '../providers/coingecko/coingecko.service';
import { DexToolsService } from '../providers/dextools/dextools.service';
import type { LunarCrushTopic } from '../providers/lunarcrush/lunarcrush.service';
import { LunarCrushService } from '../providers/lunarcrush/lunarcrush.service';
import { SmartMoneyDeskService } from '../smart-money/smart-money.service';

export type SocialSort = 'change' | 'sentiment' | 'mentions' | 'attention';

export type SocialTokenDetail = {
  id: string;
  name: string;
  symbol: string;
  image?: string;
  marketCapUsd?: number;
  marketCapRank?: number | null;
  priceUsd?: number;
  percentChange24h?: number;
  volume24hUsd?: number;
  chainId?: string;
  address?: string;
};

export type CrowdVsSmartMoney = {
  label: string;
  code: 'confirmed' | 'hype' | 'stealth' | 'unwind' | 'mixed' | 'unknown';
  detail: string;
  crowdHeat: 'hot' | 'quiet' | 'neutral';
  smartMoneySide: 'accumulating' | 'distributing' | 'flat' | 'unknown';
  smartMoney?: {
    symbol: string;
    chainId: string;
    address: string;
    change24hPct?: number;
    valueUsd?: number;
    holdersCount?: number;
  };
};

export type SocialBoardRow = {
  rank: number;
  topic: string;
  symbol: string;
  name: string;
  attention?: number;
  sentiment?: number;
  mentions?: number;
  socialDominance?: number;
  engagements?: number;
  altRank?: number;
  price?: number;
  percentChange24h?: number;
  marketCap?: number;
  categories: string[];
  chainId?: string;
  address?: string;
  exchange?: string;
  attentionEstimated?: boolean;
  sentimentEstimated?: boolean;
  socialDominanceEstimated?: boolean;
  mentionsEstimated?: boolean;
};

export type SocialBoardChain =
  | 'all'
  | 'ethereum'
  | 'solana'
  | 'robinhood'
  | 'base'
  | 'bsc'
  | 'arbitrum'
  | 'polygon';

export const SOCIAL_BOARD_CHAINS: Array<{ id: SocialBoardChain; label: string }> = [
  { id: 'all', label: 'All chains' },
  { id: 'ethereum', label: 'Ethereum' },
  { id: 'solana', label: 'Solana' },
  { id: 'robinhood', label: 'Robinhood' },
  { id: 'base', label: 'Base' },
  { id: 'bsc', label: 'BNB Chain' },
  { id: 'arbitrum', label: 'Arbitrum' },
  { id: 'polygon', label: 'Polygon' },
];

const DEFAULT_BOARD_CHAINS: SocialBoardChain[] = ['ethereum', 'solana', 'base'];

const CG_PLATFORM_TO_CHAIN: Record<string, string> = {
  ethereum: 'ethereum',
  'binance-smart-chain': 'bsc',
  'polygon-pos': 'polygon',
  'arbitrum-one': 'arbitrum',
  'optimistic-ethereum': 'optimism',
  base: 'base',
  avalanche: 'avalanche',
  solana: 'solana',
};

const CHAIN_PRIORITY: Record<string, number> = {
  ethereum: 100,
  solana: 90,
  base: 80,
  bsc: 70,
  arbitrum: 60,
  polygon: 50,
  optimism: 40,
  avalanche: 30,
};

@Injectable()
export class SocialDeskService {
  private readonly logger = new Logger(SocialDeskService.name);

  constructor(
    private readonly lunarcrush: LunarCrushService,
    private readonly coingecko: CoingeckoService,
    private readonly dextools: DexToolsService,
    private readonly market: MarketService,
    private readonly smartMoney: SmartMoneyDeskService,
    private readonly cache: CacheService,
  ) {}

  isConfigured() {
    return (
      this.dextools.isConfigured() ||
      this.coingecko.isConfigured() ||
      this.lunarcrush.isConfigured()
    );
  }

  async getBoard(input: {
    sort?: SocialSort;
    sector?: string;
    limit?: number;
    chain?: string;
  } = {}) {
    const sort = input.sort ?? 'change';
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 80);
    const chain = normalizeBoardChain(input.chain);

    if (!this.dextools.isConfigured()) {
      return emptyBoard(sort, 'Social heat unavailable — configure DexTools', undefined, chain);
    }

    const overview = await this.market.getOverview().catch(() => null);
    let items: SocialBoardRow[] = [];

    try {
      items = await this.loadGainerBoard(chain);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Leaderboard unavailable';
      this.logger.warn(`Social board gainers: ${message}`);
      return emptyBoard(sort, message, overview?.fearGreed, chain);
    }

    if (this.lunarcrush.isConfigured() && items.length) {
      const head = items.slice(0, 40);
      const tail = items.slice(40);
      const enrichedHead = await this.enrichWithSocial(head);
      items = [...enrichedHead, ...tail];
    }

    items = applyEstimatedMetrics(items);

    items = [...items].sort((a, b) => sortValue(b, sort) - sortValue(a, sort));
    items = items.slice(0, limit).map((row, index) => ({ ...row, rank: index + 1 }));

    const hotCount = items.filter((row) => isHotRow(row)).length;
    const chainLabel =
      SOCIAL_BOARD_CHAINS.find((row) => row.id === chain)?.label ?? 'All chains';

    return {
      ok: true,
      error: null as string | null,
      title: 'News Pulse',
      subtitle: `Social heat map · ${chainLabel} top gainers`,
      sort,
      chain,
      signalCount: items.length,
      hotCount,
      fearGreed: overview?.fearGreed,
      sectors: [] as string[],
      items,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTopicDesk(topicRaw: string) {
    const query = topicRaw.trim();
    if (!query) {
      return emptyTopic('', 'Topic required');
    }

    const resolved = await this.resolveToken(query).catch((error) => {
      this.logger.warn(
        `Resolve ${query}: ${error instanceof Error ? error.message : 'failed'}`,
      );
      return null;
    });

    const lcTopic = this.lunarcrush.topicSlug(query) || this.lunarcrush.topicSlug(resolved?.symbol || resolved?.name || '');
    const topic = lcTopic || query.toLowerCase();

    const [snapshot, posts, smIndex] = await Promise.all([
      this.lunarcrush.isConfigured() && lcTopic
        ? this.loadTopic(lcTopic).catch((error) => {
            this.logger.warn(
              `Topic ${lcTopic}: ${error instanceof Error ? error.message : 'failed'}`,
            );
            return null;
          })
        : Promise.resolve(null),
      this.lunarcrush.isConfigured() && lcTopic
        ? this.loadPosts(lcTopic).catch(() => [])
        : Promise.resolve([]),
      this.loadSmartMoneyIndex().catch(
        () => ({}) as Awaited<ReturnType<SocialDeskService['loadSmartMoneyIndex']>>,
      ),
    ]);

    const token = resolved ? this.toTokenDetail(resolved) : null;
    const merged = mergeTopicSnapshot(token, snapshot, query);
    const symbolKey = (merged.symbol || token?.symbol || query).toUpperCase();
    const crowdVsSmartMoney = this.classifyCrowd(merged, smIndex[symbolKey]);

    const hasData = Boolean(token || snapshot || posts.length);
    if (!hasData) {
      return {
        ok: false,
        error: 'No token or social data found for this query',
        topic,
        token,
        snapshot: null,
        posts,
        crowdVsSmartMoney: unknownCrowd(),
        fetchedAt: new Date().toISOString(),
      };
    }

    const snapshotRow = applyEstimatedMetrics([
      {
        rank: 1,
        topic: merged.topic,
        symbol: merged.symbol || token?.symbol || query.toUpperCase(),
        name: merged.title || token?.name || query,
        attention: merged.galaxyScore,
        sentiment: merged.sentiment,
        mentions: merged.socialVolume ?? merged.posts,
        socialDominance: merged.socialDominance,
        engagements: merged.interactions,
        percentChange24h: merged.percentChange24h,
        categories: merged.categories,
        chainId: token?.chainId,
        address: token?.address,
      },
    ])[0]!;

    return {
      ok: true,
      error: null as string | null,
      topic,
      token,
      snapshot: {
        topic: snapshotRow.topic,
        name: snapshotRow.name,
        symbol: snapshotRow.symbol,
        attention: snapshotRow.attention,
        sentiment: snapshotRow.sentiment,
        mentions: snapshotRow.mentions,
        socialDominance: snapshotRow.socialDominance,
        engagements: snapshotRow.engagements,
        contributors: merged.contributors,
        altRank: merged.altRank,
        price: merged.price,
        percentChange24h: merged.percentChange24h,
        marketCap: merged.marketCap,
        trend: merged.trend,
        categories: merged.categories,
        attentionEstimated: snapshotRow.attentionEstimated,
        sentimentEstimated: snapshotRow.sentimentEstimated,
        socialDominanceEstimated: snapshotRow.socialDominanceEstimated,
        mentionsEstimated: snapshotRow.mentionsEstimated,
      },
      posts,
      crowdVsSmartMoney,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getWatchlistHeat(topicsRaw: string[]) {
    const topics = [...new Set(topicsRaw.map((t) => t.trim()).filter(Boolean))].slice(0, 12);
    if (!topics.length) {
      return { ok: true, error: null as string | null, items: [], fetchedAt: new Date().toISOString() };
    }

    const rows = await mapLimit(topics, 3, async (query) => {
      try {
        const resolved = await this.resolveToken(query);
        const lcTopic = this.lunarcrush.topicSlug(resolved.symbol || resolved.name || query);
        const snap =
          this.lunarcrush.isConfigured() && lcTopic
            ? await this.loadTopic(lcTopic).catch(() => null)
            : null;
        return this.watchlistRow(resolved, snap, query);
      } catch (error) {
        this.logger.warn(
          `Watchlist heat ${query}: ${error instanceof Error ? error.message : 'failed'}`,
        );
        return null;
      }
    });

    const items = rows
      .filter((row): row is SocialBoardRow => row != null)
      .map((row) => applyEstimatedMetrics([row])[0]!)
      .sort((a, b) => sortValue(b, 'attention') - sortValue(a, 'attention'))
      .map((row, index) => ({ ...row, rank: index + 1 }));

    return {
      ok: true,
      error: null as string | null,
      items,
      fetchedAt: new Date().toISOString(),
    };
  }

  private async loadGainerBoard(chain: SocialBoardChain): Promise<SocialBoardRow[]> {
    return this.cache.getOrSet(CacheKeys.socialGainers(chain), CacheTtl.socialGainers, async () => {
      const chains =
        chain === 'all'
          ? DEFAULT_BOARD_CHAINS
          : [chain];
      const rankings = await Promise.all(
        chains.map((boardChain) =>
          this.dextools.getRanking(boardChain, 'gainers').catch((error) => {
            this.logger.warn(
              `DexTools gainers ${boardChain}: ${error instanceof Error ? error.message : 'failed'}`,
            );
            return {
              chainSlug: boardChain,
              side: 'gainers' as const,
              items: [] as Awaited<ReturnType<DexToolsService['getRanking']>>['items'],
            };
          }),
        ),
      );

      const seen = new Set<string>();
      const rows: SocialBoardRow[] = [];

      for (const ranking of rankings) {
        const chainId =
          ranking.chainSlug === 'ether' ? 'ethereum' : ranking.chainSlug || 'ethereum';
        for (const item of ranking.items) {
          const key = `${chainId}:${item.address}`;
          if (!item.address || seen.has(key)) continue;
          seen.add(key);
          rows.push({
            rank: 0,
            topic: (item.symbol || item.name || item.address).toLowerCase().replace(/\s+/g, ''),
            symbol: item.symbol || 'TOKEN',
            name: item.name || item.symbol || 'Unknown',
            price: item.priceUsd,
            percentChange24h: item.change24h,
            chainId,
            address: item.address,
            exchange: item.exchange,
            categories: [],
          });
        }
      }

      return rows.sort(
        (a, b) => (b.percentChange24h ?? Number.NEGATIVE_INFINITY) - (a.percentChange24h ?? Number.NEGATIVE_INFINITY),
      );
    });
  }

  private async enrichWithSocial(items: SocialBoardRow[]): Promise<SocialBoardRow[]> {
    const enriched = await mapLimit(items, 3, async (row) => {
      const slugs = [
        this.lunarcrush.topicSlug(row.symbol),
        this.lunarcrush.topicSlug(row.name),
      ].filter((slug, index, list) => slug && list.indexOf(slug) === index);

      for (const slug of slugs) {
        try {
          const snap = await this.loadTopic(slug);
          if (
            snap.galaxyScore == null &&
            snap.sentiment == null &&
            snap.socialDominance == null &&
            (snap.socialVolume ?? snap.posts) == null
          ) {
            continue;
          }
          return {
            ...row,
            topic: snap.topic,
            attention: snap.galaxyScore,
            sentiment: snap.sentiment,
            mentions: snap.socialVolume ?? snap.posts,
            socialDominance: snap.socialDominance,
            engagements: snap.interactions,
            altRank: snap.altRank,
            categories: snap.categories,
          };
        } catch {
          /* try next slug */
        }
      }
      return row;
    });
    return enriched;
  }

  private async resolveToken(query: string): Promise<CoingeckoCoinDetail & { chainId?: string; address?: string }> {
    return this.cache.getOrSet(CacheKeys.socialResolve(query), CacheTtl.socialResolve, async () => {
      const search = await this.coingecko.searchCoins(query);
      if (!search.normalized.length) {
        throw new Error('Token not found');
      }

      const q = query.trim().toLowerCase();
      const ordered = [...search.normalized].sort((a, b) => {
        const score = (coin: (typeof search.normalized)[0]) => {
          if (coin.id.toLowerCase() === q) return 0;
          if (coin.name.toLowerCase() === q) return 1;
          if (coin.symbol.toLowerCase() === q) return 2;
          return 3;
        };
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return (a.marketCapRank ?? 999_999) - (b.marketCapRank ?? 999_999);
      });
      const pick = ordered[0]!;

      const detail = await this.coingecko.getCoinDetail(pick.id);
      if (!detail.normalized) {
        throw new Error('Token detail unavailable');
      }

      const primary = pickPrimaryPlatform(detail.normalized.platforms);
      return { ...detail.normalized, ...primary };
    });
  }

  private async loadTopic(topic: string): Promise<LunarCrushTopic> {
    return this.cache.getOrSet(CacheKeys.socialTopic(topic), CacheTtl.socialTopic, async () => {
      const result = await this.lunarcrush.getTopic(topic);
      const { raw: _raw, ...normalized } = result.normalized;
      return normalized;
    });
  }

  private async loadPosts(topic: string) {
    return this.cache.getOrSet(CacheKeys.socialPosts(topic), CacheTtl.socialPosts, async () => {
      const result = await this.lunarcrush.getTopicPosts(topic);
      return result.items;
    });
  }

  private async loadSmartMoneyIndex() {
    return this.cache.getOrSet(CacheKeys.socialSmIndex(), CacheTtl.socialSmIndex, async () => {
      const board = await this.smartMoney.getBoard({
        chains: ['ethereum', 'solana', 'base', 'arbitrum', 'bsc'],
        limit: 80,
      });
      const map: Record<
        string,
        {
          symbol: string;
          chainId: string;
          address: string;
          change24hPct?: number;
          valueUsd?: number;
          holdersCount?: number;
          side: 'accumulating' | 'distributing' | 'flat';
        }
      > = {};
      for (const row of board.items) {
        const key = row.symbol.toUpperCase();
        const existing = map[key];
        if (!existing || Math.abs(row.change24hPct ?? 0) > Math.abs(existing.change24hPct ?? 0)) {
          map[key] = {
            symbol: row.symbol,
            chainId: row.chainId,
            address: row.address,
            change24hPct: row.change24hPct,
            valueUsd: row.valueUsd,
            holdersCount: row.holdersCount,
            side: row.side,
          };
        }
      }
      return map;
    });
  }

  private toTokenDetail(coin: CoingeckoCoinDetail & { chainId?: string; address?: string }): SocialTokenDetail {
    return {
      id: coin.id,
      name: coin.name,
      symbol: coin.symbol,
      image: coin.image,
      marketCapUsd: coin.marketCapUsd,
      marketCapRank: coin.marketCapRank,
      priceUsd: coin.currentPriceUsd,
      percentChange24h: coin.priceChange24hPct,
      volume24hUsd: coin.volume24hUsd,
      chainId: coin.chainId,
      address: coin.address,
    };
  }

  private watchlistRow(
    coin: CoingeckoCoinDetail & { chainId?: string; address?: string },
    snap: LunarCrushTopic | null,
    query: string,
  ): SocialBoardRow {
    return {
      rank: 0,
      topic: snap?.topic || coin.symbol.toLowerCase(),
      symbol: coin.symbol,
      name: coin.name,
      attention: snap?.galaxyScore,
      sentiment: snap?.sentiment,
      mentions: snap?.socialVolume ?? snap?.posts,
      socialDominance: snap?.socialDominance,
      engagements: snap?.interactions,
      price: coin.currentPriceUsd ?? snap?.price,
      percentChange24h: coin.priceChange24hPct ?? snap?.percentChange24h,
      marketCap: coin.marketCapUsd ?? snap?.marketCap,
      categories: snap?.categories ?? [],
      chainId: coin.chainId,
      address: coin.address,
    };
  }

  private classifyCrowd(
    snap: LunarCrushTopic,
    sm?: {
      symbol: string;
      chainId: string;
      address: string;
      change24hPct?: number;
      valueUsd?: number;
      holdersCount?: number;
      side: 'accumulating' | 'distributing' | 'flat';
    },
  ): CrowdVsSmartMoney {
    const crowdHeat: CrowdVsSmartMoney['crowdHeat'] = isHot(snap.galaxyScore, snap.sentiment)
      ? 'hot'
      : isQuiet(snap.galaxyScore, snap.sentiment, snap.socialDominance)
        ? 'quiet'
        : 'neutral';
    const smartMoneySide = sm?.side ?? 'unknown';

    let code: CrowdVsSmartMoney['code'] = 'unknown';
    let label = 'No Smart Money overlap';
    let detail =
      'No matching Smart Money holding for this ticker. Crowd heat stands on its own.';

    if (sm) {
      if (crowdHeat === 'hot' && smartMoneySide === 'accumulating') {
        code = 'confirmed';
        label = 'Confirmed interest';
        detail = 'High social heat and Smart Money accumulating — attention has on-chain follow-through.';
      } else if (crowdHeat === 'hot' && smartMoneySide === 'distributing') {
        code = 'hype';
        label = 'Hype / exit liquidity';
        detail = 'Crowd is loud while Smart Money is distributing — treat as a hype risk.';
      } else if (crowdHeat === 'quiet' && smartMoneySide === 'accumulating') {
        code = 'stealth';
        label = 'Stealth accumulation';
        detail = 'Social is quiet while Smart Money is buying — possible stealth bid.';
      } else if (crowdHeat === 'quiet' && smartMoneySide === 'distributing') {
        code = 'unwind';
        label = 'Quiet distribution';
        detail = 'Low social heat and Smart Money selling — unwind without a crowd.';
      } else {
        code = 'mixed';
        label = 'Mixed signal';
        detail = 'Crowd and Smart Money are not aligned enough to call a regime.';
      }
    }

    return {
      label,
      code,
      detail,
      crowdHeat,
      smartMoneySide,
      smartMoney: sm
        ? {
            symbol: sm.symbol,
            chainId: sm.chainId,
            address: sm.address,
            change24hPct: sm.change24hPct,
            valueUsd: sm.valueUsd,
            holdersCount: sm.holdersCount,
          }
        : undefined,
    };
  }
}

function mergeTopicSnapshot(
  token: SocialTokenDetail | null,
  snap: LunarCrushTopic | null,
  query: string,
): LunarCrushTopic {
  const topic = snap?.topic || token?.symbol.toLowerCase() || query.toLowerCase();
  return {
    topic,
    title: snap?.title || token?.name || query,
    symbol: snap?.symbol || token?.symbol,
    galaxyScore: snap?.galaxyScore,
    sentiment: snap?.sentiment,
    socialVolume: snap?.socialVolume ?? snap?.posts,
    socialDominance: snap?.socialDominance,
    interactions: snap?.interactions,
    contributors: snap?.contributors,
    posts: snap?.posts,
    price: snap?.price ?? token?.priceUsd,
    marketCap: snap?.marketCap ?? token?.marketCapUsd,
    percentChange24h: snap?.percentChange24h ?? token?.percentChange24h,
    altRank: snap?.altRank,
    trend: snap?.trend,
    categories: snap?.categories?.length ? snap.categories : [],
  };
}

function pickPrimaryPlatform(platforms: Record<string, string>) {
  let best: { chainId?: string; address?: string } = {};
  let bestScore = -1;
  for (const [platform, address] of Object.entries(platforms)) {
    const chainId = CG_PLATFORM_TO_CHAIN[platform];
    if (!chainId || !address) continue;
    const score = CHAIN_PRIORITY[chainId] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      best = { chainId, address: address.startsWith('0x') ? address.toLowerCase() : address };
    }
  }
  return best;
}

function emptyBoard(
  sort: SocialSort,
  error: string,
  fearGreed?: { value: number; label: string },
  chain: SocialBoardChain = 'all',
) {
  return {
    ok: false,
    error,
    title: 'News Pulse',
    subtitle: 'Social heat map · top gainers',
    sort,
    chain,
    signalCount: 0,
    hotCount: 0,
    fearGreed,
    sectors: [] as string[],
    items: [] as SocialBoardRow[],
    fetchedAt: new Date().toISOString(),
  };
}

function normalizeBoardChain(raw?: string): SocialBoardChain {
  const chain = raw?.trim().toLowerCase();
  if (
    chain === 'ethereum' ||
    chain === 'solana' ||
    chain === 'robinhood' ||
    chain === 'base' ||
    chain === 'bsc' ||
    chain === 'arbitrum' ||
    chain === 'polygon'
  ) {
    return chain;
  }
  return 'all';
}

function clampDexChange(change?: number) {
  if (change == null || !Number.isFinite(change)) return 0;
  return Math.max(-99, Math.min(500, change));
}

function dexHeatScore(change?: number) {
  const c = clampDexChange(change);
  if (c <= 0) return Math.abs(c) * 0.15;
  return c ** 1.35;
}

function estimateAttention(change?: number, rankIndex = 0) {
  const abs = Math.abs(clampDexChange(change));
  let score = 28;
  if (abs >= 100) score += 42;
  else if (abs >= 50) score += 34;
  else if (abs >= 20) score += 26;
  else if (abs >= 10) score += 18;
  else if (abs >= 5) score += 12;
  else score += abs * 0.8;
  score += Math.max(0, 18 - rankIndex * 0.6);
  return Math.min(100, Math.round(score));
}

function estimateSentiment(change?: number) {
  const c = clampDexChange(change);
  const tilt = Math.max(-22, Math.min(28, c / 4));
  return Math.round(Math.min(92, Math.max(18, 50 + tilt)));
}

function estimateMentions(change?: number, rankIndex = 0) {
  const heat = dexHeatScore(change);
  const base = 40 + heat * 8 + Math.max(0, 120 - rankIndex * 4);
  return Math.round(base);
}

function applyEstimatedMetrics(items: SocialBoardRow[]): SocialBoardRow[] {
  if (!items.length) return items;
  const heats = items.map((row) => dexHeatScore(row.percentChange24h));
  const totalHeat = heats.reduce((sum, value) => sum + value, 0);

  return items.map((row, index) => {
    const out = { ...row };
    if (out.attention == null) {
      out.attention = estimateAttention(row.percentChange24h, index);
      out.attentionEstimated = true;
    }
    if (out.sentiment == null) {
      out.sentiment = estimateSentiment(row.percentChange24h);
      out.sentimentEstimated = true;
    }
    if (out.mentions == null) {
      out.mentions = estimateMentions(row.percentChange24h, index);
      out.mentionsEstimated = true;
    }
    if (out.socialDominance == null) {
      if (items.length === 1) {
        out.socialDominance =
          Math.round(Math.min(12, Math.max(0.2, dexHeatScore(row.percentChange24h) / 8)) * 100) /
          100;
      } else if (totalHeat > 0) {
        out.socialDominance = Math.round((heats[index]! / totalHeat) * 1000) / 10;
      } else {
        out.socialDominance = 0;
      }
      out.socialDominanceEstimated = true;
    }
    return out;
  });
}

function emptyTopic(topic: string, error: string) {
  return {
    ok: false,
    error,
    topic,
    token: null as SocialTokenDetail | null,
    snapshot: null,
    posts: [] as Array<{
      id: string;
      network: string;
      title: string;
      url: string;
    }>,
    crowdVsSmartMoney: unknownCrowd(),
    fetchedAt: new Date().toISOString(),
  };
}

function isHotRow(row: SocialBoardRow) {
  return (
    (row.percentChange24h != null && row.percentChange24h >= 20) ||
    isHot(row.attention, row.sentiment)
  );
}

function isHot(attention?: number, sentiment?: number) {
  return (attention != null && attention >= 60) || (sentiment != null && sentiment >= 70);
}

function isQuiet(attention?: number, sentiment?: number, dominance?: number) {
  const lowAttention = attention == null || attention < 45;
  const lowSentiment = sentiment == null || sentiment < 50;
  const lowDom = dominance == null || dominance < 1;
  return lowAttention && lowSentiment && lowDom;
}

function sortValue(row: SocialBoardRow, sort: SocialSort) {
  switch (sort) {
    case 'sentiment':
      return row.sentiment ?? Number.NEGATIVE_INFINITY;
    case 'mentions':
      return row.mentions ?? Number.NEGATIVE_INFINITY;
    case 'attention':
      return row.attention ?? Number.NEGATIVE_INFINITY;
    default:
      return row.percentChange24h ?? Number.NEGATIVE_INFINITY;
  }
}

function unknownCrowd(): CrowdVsSmartMoney {
  return {
    label: 'Unavailable',
    code: 'unknown',
    detail: 'Crowd vs Smart Money comparison is unavailable.',
    crowdHeat: 'neutral',
    smartMoneySide: 'unknown',
  };
}

async function mapLimit<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      const item = items[idx];
      if (item === undefined) return;
      out[idx] = await mapper(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return out;
}
