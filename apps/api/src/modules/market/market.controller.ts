import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CacheKeys, CacheService, CacheTtl } from '../cache/cache.service';
import { formatPrice } from '../classify/preview.util';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { MarketService } from './market.service';

type MoverSide = 'gainers' | 'losers';

function formatChange(value?: number) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  const abs = Math.abs(value);
  if (abs >= 10_000) return `${sign}${(value / 1000).toFixed(0)}K%`;
  if (abs >= 1000) return `${sign}${(value / 1000).toFixed(1)}K%`;
  if (abs >= 100) return `${sign}${value.toFixed(0)}%`;
  return `${sign}${value.toFixed(2)}%`;
}

function chainDisplayName(chainId: string, slug: string) {
  const key = chainId === 'ether' ? 'ethereum' : chainId;
  const map: Record<string, string> = {
    ethereum: 'Ethereum',
    ether: 'Ethereum',
    solana: 'Solana',
    arbitrum: 'Arbitrum',
    base: 'Base',
    bsc: 'BNB Chain',
    polygon: 'Polygon',
    optimism: 'Optimism',
    avalanche: 'Avalanche',
    fantom: 'Fantom',
    cronos: 'Cronos',
    robinhood: 'Robinhood',
  };
  return map[key] ?? map[slug] ?? slug;
}

function normalizeChainId(slug: string, fallback: string) {
  if (slug === 'ether') return 'ethereum';
  return fallback || slug;
}

@ApiTags('market')
@Controller('market')
export class MarketController {
  constructor(
    private readonly dextools: DexToolsService,
    private readonly market: MarketService,
    private readonly cache: CacheService,
  ) {}

  @Get('movers')
  @ApiOperation({ summary: '24h top gainers or losers (public, no provider names)' })
  @ApiOkResponse({ description: 'Movers list for the preview widget' })
  async movers(
    @Query('side') sideRaw?: string,
    @Query('chain') chainRaw?: string,
  ) {
    const side: MoverSide = sideRaw === 'losers' ? 'losers' : 'gainers';
    const chainId = (chainRaw || 'ethereum').trim() || 'ethereum';

    const data = await this.cache.getOrSet(
      CacheKeys.movers(side, chainId),
      CacheTtl.movers,
      () => this.loadMovers(side, chainId),
    );

    return { success: true, data };
  }

  @Get('smart-money')
  @ApiOperation({
    summary: 'Smart money accumulation signals (public, no provider names)',
  })
  @ApiOkResponse({ description: 'Tokens smart money is accumulating' })
  async smartMoney() {
    const data = await this.market.getSmartMoneySignals();
    return { success: true, data };
  }

  @Get('overview')
  @ApiOperation({
    summary: 'Global market overview + fear & greed (public, no provider names)',
  })
  @ApiOkResponse({ description: 'Market cap, volume, BTC dominance, fear & greed' })
  async overview() {
    const data = await this.market.getOverview();
    return { success: true, data };
  }

  private async loadMovers(side: MoverSide, chainId: string) {
    if (!this.dextools.isConfigured()) {
      return {
        side,
        chainId,
        chainName: chainId === 'ethereum' ? 'Ethereum' : chainId,
        title: side === 'gainers' ? 'Top Gainers' : 'Top Losers',
        subtitle: '24h movers unavailable',
        items: [],
      };
    }

    const ranking = await this.dextools.getRanking(chainId, side);
    const chainName = chainDisplayName(chainId, ranking.chainSlug);

    return {
      side,
      chainId: normalizeChainId(ranking.chainSlug, chainId),
      chainName,
      title: side === 'gainers' ? 'Top Gainers' : 'Top Losers',
      subtitle: `${chainName} · 24h`,
      items: ranking.items.slice(0, 12).map((item) => ({
        rank: item.rank,
        symbol: item.symbol || 'TOKEN',
        name: item.name,
        address: item.address,
        chainId: normalizeChainId(ranking.chainSlug, chainId),
        priceUsd: formatPrice(item.priceUsd),
        change24h: item.change24h,
        changeLabel: formatChange(item.change24h),
        exchange: item.exchange,
      })),
    };
  }

  @Get('trending')
  @ApiOperation({ summary: 'Trending / rank tokens' })
  async trending(
    @Query('chain') chainRaw?: string,
    @Query('interval') interval?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.market.getTrending({
      chain: (chainRaw || 'solana').trim().toLowerCase(),
      interval: interval || '1h',
      limit: Math.min(Math.max(Number(limitRaw) || 25, 1), 100),
    });
    return { success: data.ok, data };
  }

  @Get('trenches')
  @ApiOperation({ summary: 'Launchpad trenches (new / near complete / graduated)' })
  async trenches(
    @Query('chain') chainRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.market.getTrenches({
      chain: (chainRaw || 'solana').trim().toLowerCase(),
      limit: Math.min(Math.max(Number(limitRaw) || 40, 1), 100),
    });
    return { success: data.ok, data };
  }

  @Get('signals')
  @ApiOperation({ summary: 'Live token signal feed' })
  async signals(
    @Query('chain') chainRaw?: string,
    @Query('signalType') signalType?: string,
  ) {
    const data = await this.market.getSignals({
      chain: (chainRaw || 'solana').trim().toLowerCase(),
      signalType,
    });
    return { success: data.ok, data };
  }

  @Get('hot-searches')
  @ApiOperation({ summary: 'Hot-search token ranking' })
  async hotSearches(
    @Query('chain') chainRaw?: string,
    @Query('interval') interval?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.market.getHotSearches({
      chain: chainRaw?.trim().toLowerCase(),
      interval: interval || '24h',
      limit: Math.min(Math.max(Number(limitRaw) || 50, 1), 500),
    });
    return { success: data.ok, data };
  }

  @Get('kol-feed')
  @ApiOperation({ summary: 'KOL trade feed' })
  async kolFeed(
    @Query('chain') chainRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.market.getKolFeed({
      chain: (chainRaw || 'solana').trim().toLowerCase(),
      limit: Math.min(Math.max(Number(limitRaw) || 50, 1), 200),
    });
    return { success: data.ok, data };
  }

  @Get('smart-money-trades')
  @ApiOperation({ summary: 'Smart-money trade feed' })
  async smartMoneyTrades(
    @Query('chain') chainRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const data = await this.market.getSmartMoneyTradeFeed({
      chain: (chainRaw || 'solana').trim().toLowerCase(),
      limit: Math.min(Math.max(Number(limitRaw) || 50, 1), 200),
    });
    return { success: data.ok, data };
  }
}
