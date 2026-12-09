import { Injectable, Logger } from '@nestjs/common';

import { CacheKeys, CacheService, CacheTtl } from '../cache/cache.service';
import { BitqueryService } from '../providers/bitquery/bitquery.service';
import { CoingeckoService } from '../providers/coingecko/coingecko.service';
import { CoinstatsService } from '../providers/coinstats/coinstats.service';
import { GmgnGatewayService } from '../providers/gmgn/gmgn-gateway.service';
import { GmgnService } from '../providers/gmgn/gmgn.service';
import { fromGmgnChain } from '../providers/gmgn/gmgn-chains';
import { NansenService } from '../providers/nansen/nansen.service';

export type SmartMoneySignal = {
  rank: number;
  symbol: string;
  address: string;
  chainId: string;
  change24hPct?: number;
  valueUsd?: number;
  holdersCount?: number;
  marketCapUsd?: number;
  sectors?: string[];
};

export type SmartMoneyPayload = {
  title: string;
  subtitle: string;
  signalCount: number;
  accumulatingCount: number;
  items: SmartMoneySignal[];
  series: number[];
  fetchedAt: string;
  degraded?: boolean;
};

export type MarketOverviewPayload = {
  marketCapUsd?: number;
  volume24hUsd?: number;
  btcDominancePct?: number;
  marketCapChange24hPct?: number;
  volumeChange24hPct?: number;
  btcDominanceChangePct?: number;
  fearGreed?: { value: number; label: string };
  fetchedAt: string;
  degraded?: boolean;
};

function formatUsdCompact(value?: number) {
  if (value == null || !Number.isFinite(value)) return undefined;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  constructor(
    private readonly nansen: NansenService,
    private readonly bitquery: BitqueryService,
    private readonly coinstats: CoinstatsService,
    private readonly coingecko: CoingeckoService,
    private readonly gmgn: GmgnService,
    private readonly gmgnGateway: GmgnGatewayService,
    private readonly cache: CacheService,
  ) {}

  async getOverview(): Promise<MarketOverviewPayload> {
    return this.cache.getOrSet(CacheKeys.marketOverview(), CacheTtl.marketOverview, () =>
      this.loadOverview(),
    );
  }

  async getSmartMoneySignals(): Promise<SmartMoneyPayload> {
    return this.cache.getOrSet(CacheKeys.smartMoney(), CacheTtl.smartMoney, () =>
      this.loadSmartMoneySignals(),
    );
  }

  private async loadOverview(): Promise<MarketOverviewPayload> {
    const [csMarkets, cgMarkets, csFear, altFear] = await Promise.all([
      this.coinstats.isConfigured()
        ? this.coinstats.getMarkets()
        : Promise.resolve({ provider: 'coinstats' as const, raw: null, normalized: null }),
      this.coingecko.getGlobalMarkets(),
      this.coinstats.isConfigured()
        ? this.coinstats.getFearAndGreed()
        : Promise.resolve({ provider: 'coinstats' as const, raw: null, normalized: null }),
      this.coingecko.getFearAndGreed(),
    ]);

    const metrics = csMarkets.normalized ?? cgMarkets.normalized;
    const fear = csFear.normalized ?? altFear.normalized;
    const degraded = !csMarkets.normalized;

    if (!metrics) {
      this.logger.warn('Market overview metrics unavailable from all providers');
    }

    return {
      ...metrics,
      fearGreed: fear ?? undefined,
      fetchedAt: new Date().toISOString(),
      degraded: degraded || !metrics,
    };
  }

  private async loadSmartMoneySignals(): Promise<SmartMoneyPayload> {
    const nansenResult = this.nansen.isConfigured()
      ? await this.nansen.getSmartMoneyHoldings({
          chains: ['ethereum', 'solana', 'base'],
          minHolders: 1,
          minChange24hPct: 0,
          limit: 25,
        })
      : { provider: 'nansen' as const, raw: null, normalized: [] };

    if (nansenResult.normalized.length) {
      const items: SmartMoneySignal[] = nansenResult.normalized.slice(0, 20).map((row, index) => ({
        rank: index + 1,
        symbol: row.symbol.replace(/^[^\w]+/, '').trim() || row.symbol,
        address: row.tokenAddress,
        chainId: row.chain,
        change24hPct: row.change24hPct,
        valueUsd: row.valueUsd,
        holdersCount: row.holdersCount,
        marketCapUsd: row.marketCapUsd,
        sectors: row.sectors,
      }));

      const accumulatingCount = items.filter(
        (item) => typeof item.change24hPct === 'number' && item.change24hPct >= 10,
      ).length;

      const series = items
        .slice(0, 7)
        .map((item) => Math.min(Math.abs(item.change24hPct ?? 0), 200));

      const top = items[0];
      const topHint = top
        ? `${top.symbol} ${typeof top.change24hPct === 'number' ? `${top.change24hPct >= 0 ? '+' : ''}${top.change24hPct.toFixed(0)}%` : ''}`.trim()
        : 'Live holdings';

      return {
        title: 'Smart Money',
        subtitle: `Accumulating · ${topHint}${formatUsdCompact(top?.valueUsd) ? ` · ${formatUsdCompact(top?.valueUsd)}` : ''}`,
        signalCount: items.length,
        accumulatingCount,
        items,
        series: series.length ? series : [0],
        fetchedAt: new Date().toISOString(),
      };
    }

    this.logger.warn('Smart money primary empty — attempting alternate feeds');
    const gmgnFeed = await this.loadGmgnSmartMoneyFallback();
    if (gmgnFeed.items.length) return gmgnFeed;
    return this.bitqueryFallback();
  }

  async getTrending(input: { chain: string; interval?: string; limit?: number }) {
    if (!this.gmgn.isConfigured()) {
      return { ok: false as const, error: 'Market rank feed not configured', items: [] };
    }
    const result = await this.gmgn.getTrending(input);
    return {
      ok: result.ok,
      error: result.error,
      items: result.items,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTrenches(input: { chain: string; limit?: number }) {
    if (!this.gmgnGateway.isConfigured()) {
      return { ok: false as const, error: 'Trenches feed not configured', data: null };
    }
    const result = await this.gmgnGateway.call('gmgn_market_trenches', {
      chain: input.chain,
      limit: input.limit ?? 40,
    });
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getSignals(input: { chain: string; signalType?: string }) {
    if (!this.gmgnGateway.isConfigured()) {
      return { ok: false as const, error: 'Signals feed not configured', data: null };
    }
    const result = await this.gmgnGateway.call('gmgn_market_signal', {
      chain: input.chain,
      signalType: input.signalType,
    });
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getHotSearches(input: { chain?: string; interval?: string; limit?: number }) {
    if (!this.gmgnGateway.isConfigured()) {
      return { ok: false as const, error: 'Hot searches feed not configured', data: null };
    }
    const result = await this.gmgnGateway.call('gmgn_market_hot_searches', {
      chain: input.chain,
      interval: input.interval ?? '24h',
      limit: input.limit ?? 50,
    });
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getKolFeed(input: { chain?: string; limit?: number }) {
    if (!this.gmgn.isConfigured()) {
      return { ok: false as const, error: 'KOL feed not configured', data: null };
    }
    const result = await this.gmgn.getKolFeed(input);
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getSmartMoneyTradeFeed(input: { chain?: string; limit?: number }) {
    if (!this.gmgn.isConfigured()) {
      return { ok: false as const, error: 'Smart money trade feed not configured', data: null };
    }
    const result = await this.gmgn.getSmartMoneyFeed(input);
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
      fetchedAt: new Date().toISOString(),
    };
  }

  private async loadGmgnSmartMoneyFallback(): Promise<SmartMoneyPayload> {
    if (!this.gmgn.isConfigured()) {
      return {
        title: 'Smart Money',
        subtitle: 'Signals unavailable',
        signalCount: 0,
        accumulatingCount: 0,
        items: [],
        series: [0],
        fetchedAt: new Date().toISOString(),
        degraded: true,
      };
    }
    const feed = await this.gmgn.getSmartMoneyFeed({ chain: 'solana', limit: 25 });
    const rows = Array.isArray((feed.data as { list?: unknown })?.list)
      ? ((feed.data as { list: Array<Record<string, unknown>> }).list)
      : Array.isArray(feed.data)
        ? (feed.data as Array<Record<string, unknown>>)
        : [];
    const items: SmartMoneySignal[] = rows.slice(0, 20).map((row, index) => ({
      rank: index + 1,
      symbol: String(row.symbol ?? row.token_symbol ?? 'TOKEN').replace(/^[^\w]+/, '').trim() || 'TOKEN',
      address: String(row.token_address ?? row.address ?? ''),
      chainId: fromGmgnChain(String(row.chain ?? 'sol')),
      change24hPct:
        typeof row.price_change_percent === 'number' ? row.price_change_percent : undefined,
      valueUsd: typeof row.amount_usd === 'number' ? row.amount_usd : undefined,
      marketCapUsd: typeof row.market_cap === 'number' ? row.market_cap : undefined,
    }));
    return {
      title: 'Smart Money',
      subtitle: items.length ? 'Live trade feed (degraded)' : 'Signals unavailable',
      signalCount: items.length,
      accumulatingCount: items.filter((i) => (i.change24hPct ?? 0) >= 10).length,
      items,
      series: items.slice(0, 7).map((i) => Math.min(Math.abs(i.change24hPct ?? 0), 200)),
      fetchedAt: new Date().toISOString(),
      degraded: true,
    };
  }

  private async bitqueryFallback(): Promise<SmartMoneyPayload> {
    if (!this.bitquery.isConfigured()) {
      return {
        title: 'Smart Money',
        subtitle: 'Signals unavailable',
        signalCount: 0,
        accumulatingCount: 0,
        items: [],
        series: [0],
        fetchedAt: new Date().toISOString(),
        degraded: true,
      };
    }

    const activity = await this.bitquery.getActiveSolanaSigners(12);
    const items: SmartMoneySignal[] = activity.normalized.map((row, index) => ({
      rank: index + 1,
      symbol: row.label,
      address: row.address,
      chainId: 'solana',
      valueUsd: row.volumeUsd,
    }));

    return {
      title: 'Smart Money',
      subtitle: items.length ? 'Active Solana flow (degraded)' : 'Signals unavailable',
      signalCount: items.length,
      accumulatingCount: items.length,
      items,
      series: items.slice(0, 7).map((item) => item.valueUsd ?? 0),
      fetchedAt: new Date().toISOString(),
      degraded: true,
    };
  }
}
