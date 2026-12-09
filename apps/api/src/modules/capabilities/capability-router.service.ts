import { Injectable, Logger } from '@nestjs/common';

import { BitqueryService } from '../providers/bitquery/bitquery.service';
import { GmgnService } from '../providers/gmgn/gmgn.service';
import { BreadcrumbsService } from '../providers/breadcrumbs/breadcrumbs.service';
import { CoingeckoService } from '../providers/coingecko/coingecko.service';
import { CoinstatsService } from '../providers/coinstats/coinstats.service';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { EthplorerService } from '../providers/ethplorer/ethplorer.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { LunarCrushService } from '../providers/lunarcrush/lunarcrush.service';
import { NansenGatewayService } from '../providers/nansen/nansen-gateway.service';
import { NansenService } from '../providers/nansen/nansen.service';
import { SearchResolverService } from '../search-resolver/search-resolver.service';
import {
  type CapabilityResult,
  displayChainName,
  isDexToolsMoverChain,
  normalizeMoverChain,
} from './capability.types';
import { buildBuyFlowStats, buildHolderConcentration } from './holder-concentration';
import { buildWindowStats, resolveStatsWindow } from './window-stats';

type Attempt = CapabilityResult['attempts'][number];

/**
 * Capability router: Nansen-first where it owns the job, with explicit failover
 * to GMGN / DexTools / Bitquery / Ethplorer / CoinStats→CoinGecko / Breadcrumbs→GoPlus / LunarCrush.
 * Shared by Ask tools and Investigate collection.
 */
@Injectable()
export class CapabilityRouterService {
  private readonly logger = new Logger(CapabilityRouterService.name);

  constructor(
    private readonly nansen: NansenService,
    private readonly nansenGateway: NansenGatewayService,
    private readonly gmgn: GmgnService,
    private readonly dextools: DexToolsService,
    private readonly bitquery: BitqueryService,
    private readonly ethplorer: EthplorerService,
    private readonly coinstats: CoinstatsService,
    private readonly coingecko: CoingeckoService,
    private readonly goplus: GoPlusService,
    private readonly breadcrumbs: BreadcrumbsService,
    private readonly lunarcrush: LunarCrushService,
    private readonly resolver: SearchResolverService,
  ) {}

  /**
   * Top movers / pumping.
   * DexTools rankings are primary (incl. robinhood). If DexTools fails on
   * eth/sol/base, degrade to Nansen Smart Money holdings sorted by Δ%.
   */
  async tokenMovers(input: {
    chain: string;
    side?: 'gainers' | 'losers';
    limit?: number;
  }): Promise<CapabilityResult> {
    const capability = 'token.movers';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain || 'ethereum');
    const side = input.side === 'losers' ? 'losers' : 'gainers';
    const limit = Math.min(Math.max(input.limit ?? 10, 1), 25);

    if (this.dextools.isConfigured() && isDexToolsMoverChain(chain)) {
      try {
        const ranking = await this.dextools.getRanking(chain, side);
        const items = ranking.items.slice(0, limit);
        if (items.length) {
          attempts.push({ source: 'dextools', ok: true });
          return {
            ok: true,
            capability,
            source: 'dextools',
            degraded: false,
            attempts,
            data: { chain, chainSlug: ranking.chainSlug, side, items },
          };
        }
        attempts.push({ source: 'dextools', ok: false, error: 'empty ranking' });
      } catch (error) {
        attempts.push({
          source: 'dextools',
          ok: false,
          error: error instanceof Error ? error.message : 'dextools failed',
        });
      }
    } else if (!this.dextools.isConfigured()) {
      attempts.push({ source: 'dextools', ok: false, error: 'DEXTOOLS_API_KEY missing' });
    } else {
      attempts.push({
        source: 'dextools',
        ok: false,
        error: `Unsupported movers chain: ${chain}`,
      });
    }

    if (this.gmgn.isConfigured()) {
      try {
        const trending = await this.gmgn.getTrending({
          chain,
          interval: '1h',
          limit,
        });
        if (trending.ok && trending.items.length) {
          const sorted = [...trending.items].sort((a, b) => {
            const ca = a.changePct ?? 0;
            const cb = b.changePct ?? 0;
            return side === 'losers' ? ca - cb : cb - ca;
          });
          const items = sorted.slice(0, limit).map((row, idx) => ({
            rank: idx + 1,
            symbol: row.symbol,
            address: row.address,
            chainId: row.chainId,
            change24hPct: row.changePct ?? undefined,
            priceUsd: row.priceUsd ?? undefined,
            volumeUsd: row.volumeUsd ?? undefined,
            marketCapUsd: row.marketCapUsd ?? undefined,
            liquidityUsd: row.liquidityUsd ?? undefined,
          }));
          attempts.push({ source: 'gmgn', ok: true });
          return {
            ok: true,
            capability,
            source: 'gmgn',
            degraded: true,
            reason: 'Primary movers feed unavailable; alternate rank used',
            attempts,
            data: { chain, chainSlug: chain, side, items },
          };
        }
        attempts.push({ source: 'gmgn', ok: false, error: trending.error || 'empty' });
      } catch (error) {
        attempts.push({
          source: 'gmgn',
          ok: false,
          error: error instanceof Error ? error.message : 'rank feed failed',
        });
      }
    }

    // Degraded: Nansen SM board as momentum proxy (not pure price movers)
    if (
      this.nansen.isConfigured() &&
      side === 'gainers' &&
      ['ethereum', 'solana', 'base', 'arbitrum', 'bsc'].includes(chain)
    ) {
      try {
        const board = await this.nansen.getSmartMoneyHoldings({
          chains: [chain],
          orderBy: 'balance_24h_percent_change',
          limit,
        });
        if (board.normalized.length) {
          attempts.push({ source: 'nansen', ok: true });
          return {
            ok: true,
            capability,
            source: 'nansen',
            degraded: true,
            reason: 'Primary movers feed unavailable; Smart Money Δ% proxy',
            attempts,
            data: {
              chain,
              side,
              note: 'Smart Money holdings sorted by 24h Δ% (momentum proxy)',
              items: board.normalized.slice(0, limit).map((row, i) => ({
                rank: i + 1,
                address: row.tokenAddress,
                symbol: row.symbol,
                chain: row.chain,
                change24h: row.change24hPct,
                valueUsd: row.valueUsd,
                marketCapUsd: row.marketCapUsd,
                holdersCount: row.holdersCount,
              })),
            },
          };
        }
        attempts.push({
          source: 'nansen',
          ok: false,
          error: board.error || 'empty',
        });
      } catch (error) {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: error instanceof Error ? error.message : 'nansen failed',
        });
      }
    }

    return this.fail(capability, attempts, 'No movers available');
  }

  async tokenSnapshot(input: {
    chain: string;
    address: string;
  }): Promise<CapabilityResult> {
    const capability = 'token.snapshot';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();

    if (this.dextools.isConfigured()) {
      try {
        const snap = await this.dextools.getTokenSnapshot(chain, address);
        attempts.push({ source: 'dextools', ok: true });
        return {
          ok: true,
          capability,
          source: 'dextools',
          degraded: false,
          attempts,
          data: snap,
        };
      } catch (error) {
        attempts.push({
          source: 'dextools',
          ok: false,
          error: error instanceof Error ? error.message : 'dextools failed',
        });
      }
    } else {
      attempts.push({ source: 'dextools', ok: false, error: 'DEXTOOLS_API_KEY missing' });
    }

    return this.fail(capability, attempts, 'Token snapshot unavailable');
  }

  async tokenSearch(input: { query: string }): Promise<CapabilityResult> {
    const capability = 'token.search';
    const attempts: Attempt[] = [];
    const query = input.query.trim();
    if (!query) return this.fail(capability, attempts, 'query required');

    if (this.nansen.isConfigured()) {
      try {
        const search = await this.nansen.searchToken(query);
        if (search.normalized.results.length > 0) {
          attempts.push({ source: 'nansen', ok: true });
          return {
            ok: true,
            capability,
            source: 'nansen',
            degraded: false,
            attempts,
            data: { matches: search.normalized.results.slice(0, 8) },
          };
        }
        attempts.push({ source: 'nansen', ok: false, error: 'no matches' });
      } catch (error) {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: error instanceof Error ? error.message : 'nansen search failed',
        });
      }
    }

    try {
      const resolution = await this.resolver.resolve({ query });
      const hit = Boolean(resolution.resolved || resolution.candidates?.length);
      attempts.push({ source: 'resolve', ok: hit });
      if (hit) {
        return {
          ok: true,
          capability,
          source: 'resolve',
          degraded: true,
          reason: attempts.find((a) => a.source === 'nansen' && !a.ok)?.error,
          attempts,
          data: resolution,
        };
      }
    } catch (error) {
      attempts.push({
        source: 'resolve',
        ok: false,
        error: error instanceof Error ? error.message : 'resolve failed',
      });
    }

    return this.fail(capability, attempts, 'No matches from SIC search');
  }

  async marketOverview(): Promise<CapabilityResult> {
    const capability = 'market.overview';
    const attempts: Attempt[] = [];

    const [csMarkets, cgMarkets, csFg, cgFg] = await Promise.all([
      this.coinstats.isConfigured()
        ? this.coinstats.getMarkets()
        : Promise.resolve({ provider: 'coinstats' as const, raw: null, normalized: null }),
      this.coingecko.getGlobalMarkets(),
      this.coinstats.isConfigured()
        ? this.coinstats.getFearAndGreed()
        : Promise.resolve({ provider: 'coinstats' as const, raw: null, normalized: null }),
      this.coingecko.getFearAndGreed(),
    ]);

    if (csMarkets.normalized) {
      attempts.push({ source: 'coinstats', ok: true });
      const fg = csFg.normalized ?? cgFg.normalized ?? undefined;
      if (!csFg.normalized && cgFg.normalized) {
        attempts.push({ source: 'coingecko', ok: true });
      }
      return {
        ok: true,
        capability,
        source: 'coinstats',
        degraded: !csFg.normalized && Boolean(cgFg.normalized),
        attempts,
        data: { ...csMarkets.normalized, fearGreed: fg, fetchedAt: new Date().toISOString() },
      };
    }
    attempts.push({
      source: 'coinstats',
      ok: false,
      error: this.coinstats.isConfigured() ? 'no data' : 'COINSTATS_API_KEY missing',
    });

    if (cgMarkets.normalized) {
      attempts.push({ source: 'coingecko', ok: true });
      return {
        ok: true,
        capability,
        source: 'coingecko',
        degraded: true,
        reason: 'CoinStats unavailable',
        attempts,
        data: {
          ...cgMarkets.normalized,
          fearGreed: cgFg.normalized ?? undefined,
          fetchedAt: new Date().toISOString(),
        },
      };
    }
    attempts.push({ source: 'coingecko', ok: false, error: 'no data' });

    return this.fail(capability, attempts, 'Market overview unavailable');
  }

  async addressRisk(input: {
    chain: string;
    address: string;
  }): Promise<CapabilityResult> {
    const capability = 'graph.risk';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();

    if (this.breadcrumbs.isConfigured()) {
      const risk = await this.breadcrumbs.getRiskAddress(address, chain);
      if (risk.ok) {
        attempts.push({ source: 'breadcrumbs', ok: true });
        return {
          ok: true,
          capability,
          source: 'breadcrumbs',
          degraded: false,
          attempts,
          data: risk.data,
        };
      }
      attempts.push({
        source: 'breadcrumbs',
        ok: false,
        error: risk.error || `status ${risk.status}`,
      });
    } else {
      attempts.push({ source: 'breadcrumbs', ok: false, error: 'BREADCRUMBS_API_KEY missing' });
    }

    if (this.goplus.isConfigured()) {
      try {
        const goPlusChain = this.goPlusChainId(chain);
        const sec = await this.goplus.getAddressSecurity(address, goPlusChain);
        attempts.push({ source: 'goplus', ok: true });
        return {
          ok: true,
          capability,
          source: 'goplus',
          degraded: true,
          reason: attempts.find((a) => a.source === 'breadcrumbs' && !a.ok)?.error,
          attempts,
          data: sec,
        };
      } catch (error) {
        attempts.push({
          source: 'goplus',
          ok: false,
          error: error instanceof Error ? error.message : 'goplus failed',
        });
      }
    }

    return this.fail(capability, attempts, 'Address risk unavailable');
  }

  async addressPath(input: {
    chain: string;
    addresses: string[];
  }): Promise<CapabilityResult> {
    const capability = 'graph.path';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const addresses = input.addresses.map((a) => a.trim()).filter(Boolean);

    if (!this.breadcrumbs.isConfigured()) {
      attempts.push({ source: 'breadcrumbs', ok: false, error: 'BREADCRUMBS_API_KEY missing' });
      return this.fail(capability, attempts, 'Path finder unavailable');
    }

    const result = await this.breadcrumbs.findRelationships(addresses, chain);
    if (result.ok) {
      attempts.push({ source: 'breadcrumbs', ok: true });
      return {
        ok: true,
        capability,
        source: 'breadcrumbs',
        degraded: false,
        attempts,
        data: result.data,
      };
    }
    attempts.push({
      source: 'breadcrumbs',
      ok: false,
      error: result.error || `status ${result.status}`,
    });
    return this.fail(capability, attempts, 'No relationship path found');
  }

  async socialBuzz(input: { topic: string }): Promise<CapabilityResult> {
    const capability = 'social.buzz';
    const attempts: Attempt[] = [];
    const topic = input.topic.trim();
    if (!topic) return this.fail(capability, attempts, 'topic required');

    if (!this.lunarcrush.isConfigured()) {
      attempts.push({ source: 'lunarcrush', ok: false, error: 'LUNARCRUSH_API_KEY missing' });
      return this.fail(capability, attempts, 'Social buzz unavailable');
    }

    try {
      const data = await this.lunarcrush.getTopic(topic);
      attempts.push({ source: 'lunarcrush', ok: true });
      return {
        ok: true,
        capability,
        source: 'lunarcrush',
        degraded: false,
        attempts,
        data: data.normalized,
      };
    } catch (error) {
      attempts.push({
        source: 'lunarcrush',
        ok: false,
        error: error instanceof Error ? error.message : 'lunarcrush failed',
      });
      return this.fail(capability, attempts, 'Social buzz unavailable');
    }
  }

  async tokenHolders(input: {
    chain: string;
    address: string;
    limit?: number;
  }): Promise<CapabilityResult> {
    const capability = 'token.holders';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();
    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);

    const meta = await this.resolveHolderMeta(chain, address, attempts);

    const pack = (
      source: CapabilityResult['source'],
      holders: Array<Record<string, unknown>>,
      extra?: { labels?: boolean; degraded?: boolean; reason?: string },
    ): CapabilityResult => {
      const rows = holders.slice(0, limit).map((h) => this.normalizeHolderRecord(h));
      const concentration = buildHolderConcentration(rows, {
        totalHolders: meta.totalHolders,
        circulatingSupply: meta.circulatingSupply,
      });
      return {
        ok: true,
        capability,
        source,
        degraded: Boolean(extra?.degraded),
        reason: extra?.reason,
        attempts,
        data: {
          chain,
          chainName: displayChainName(chain),
          tokenAddress: address,
          holders: rows,
          labels: extra?.labels ?? false,
          totalHolders: meta.totalHolders,
          circulatingSupply: meta.circulatingSupply,
          concentration,
        },
      };
    };

    if (this.nansen.isConfigured()) {
      const nansenLimit = Math.min(limit, 25);
      const nansen = await this.nansen.getTokenTopHolders({
        chain,
        tokenAddress: address,
        limit: nansenLimit,
      });
      if (nansen.ok && nansen.normalized.length > 0) {
        attempts.push({ source: 'nansen', ok: true });
        return pack(
          'nansen',
          nansen.normalized as unknown as Array<Record<string, unknown>>,
          { labels: true },
        );
      }
      attempts.push({
        source: 'nansen',
        ok: false,
        error: nansen.error || 'empty',
      });
    }

    if (this.gmgn.isConfigured()) {
      try {
        const gmgn = await this.gmgn.getTokenTopHolders({
          chain,
          tokenAddress: address,
          limit,
        });
        if (gmgn.ok && gmgn.normalized.length > 0) {
          attempts.push({ source: 'gmgn', ok: true });
          return pack(
            'gmgn',
            gmgn.normalized as unknown as Array<Record<string, unknown>>,
            {
              labels: true,
              degraded: true,
              reason: 'Primary holders feed unavailable; alternate holders used',
            },
          );
        }
        attempts.push({ source: 'gmgn', ok: false, error: gmgn.error || 'empty' });
      } catch (error) {
        attempts.push({
          source: 'gmgn',
          ok: false,
          error: error instanceof Error ? error.message : 'holders feed failed',
        });
      }
    }

    // Bitquery has no Robinhood network — never map RH → eth
    if (this.bitquery.isConfigured() && chain !== 'solana' && chain !== 'robinhood') {
      try {
        const bq = await this.bitquery.getEvmTokenHolders({
          tokenAddress: address,
          chain,
          limit: Math.min(limit, 25),
        });
        if (bq.ok && bq.normalized.length) {
          attempts.push({ source: 'bitquery', ok: true });
          return pack('bitquery', bq.normalized as unknown as Array<Record<string, unknown>>, {
            labels: false,
            degraded: true,
            reason: 'Primary holders feed unavailable; backup holders used',
          });
        }
        attempts.push({ source: 'bitquery', ok: false, error: bq.error || 'empty' });
      } catch (error) {
        attempts.push({
          source: 'bitquery',
          ok: false,
          error: error instanceof Error ? error.message : 'bitquery failed',
        });
      }
    } else if (chain === 'robinhood') {
      attempts.push({
        source: 'bitquery',
        ok: false,
        error: 'robinhood not supported on backup holders',
      });
    }

    if (chain === 'ethereum') {
      try {
        const eth = await this.ethplorer.getTopTokenHolders(address, Math.min(limit, 100));
        if (eth.ok && eth.normalized.length) {
          attempts.push({ source: 'ethplorer', ok: true });
          return pack('ethplorer', eth.normalized as unknown as Array<Record<string, unknown>>, {
            labels: false,
            degraded: true,
            reason: 'Primary holders feeds unavailable; tertiary holders used',
          });
        }
        attempts.push({ source: 'ethplorer', ok: false, error: eth.error || 'empty' });
      } catch (error) {
        attempts.push({
          source: 'ethplorer',
          ok: false,
          error: error instanceof Error ? error.message : 'ethplorer failed',
        });
      }
    }

    return this.fail(capability, attempts, 'Holders unavailable');
  }

  /**
   * Full holder analysis for Ask: concentration, mean holding, optional mean/median buy.
   */
  async tokenHolderAnalysis(input: {
    chain: string;
    address: string;
    limit?: number;
    percentile?: number;
    lookbackDays?: number;
    includeBuyFlow?: boolean;
  }): Promise<CapabilityResult> {
    const capability = 'token.holder_analysis';
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
    const lookbackDays = Math.min(Math.max(input.lookbackDays ?? 7, 1), 90);
    const includeBuyFlow = input.includeBuyFlow !== false;
    const percentile =
      typeof input.percentile === 'number' && input.percentile > 0 && input.percentile <= 100
        ? input.percentile
        : undefined;

    const holdersResult = await this.tokenHolders({ chain, address, limit });
    const attempts: Attempt[] = [...holdersResult.attempts];

    if (!holdersResult.ok || !holdersResult.data || typeof holdersResult.data !== 'object') {
      return this.fail(
        capability,
        attempts,
        holdersResult.error || 'Holders unavailable for analysis',
      );
    }

    const holderData = holdersResult.data as {
      holders?: Array<Record<string, unknown>>;
      totalHolders?: number | null;
      circulatingSupply?: number | null;
      concentration?: unknown;
      labels?: boolean;
    };

    const percentiles = percentile
      ? Array.from(new Set([percentile, 10, 16, 25, 50])).sort((a, b) => a - b)
      : undefined;

    const rows = (holderData.holders ?? []).map((h) => this.normalizeHolderRecord(h));
    const concentration = buildHolderConcentration(rows, {
      totalHolders: holderData.totalHolders ?? null,
      circulatingSupply: holderData.circulatingSupply ?? null,
      percentiles,
    });

    let buyFlow: ReturnType<typeof buildBuyFlowStats> | null = null;
    if (includeBuyFlow && this.nansenGateway.isConfigured()) {
      try {
        const bought = await this.nansenGateway.call(
          'nansen_token_who_bought_sold',
          {
            tokenAddress: address,
            chain,
            buyOrSell: 'BUY',
            lookbackDays,
            limit: 50,
          },
          {},
        );
        if (bought.ok) {
          attempts.push({ source: 'nansen', ok: true });
          const volumes = this.extractBuyVolumesUsd(bought.data);
          buyFlow = buildBuyFlowStats(volumes, { side: 'BUY', lookbackDays });
        } else {
          attempts.push({
            source: 'nansen',
            ok: false,
            error: bought.error || 'who-bought unavailable',
          });
        }
      } catch (error) {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: error instanceof Error ? error.message : 'who-bought failed',
        });
      }
    }

    const asked =
      percentile != null
        ? concentration?.populationPercentiles.find((p) => p.holderPercentile === percentile) ??
          concentration?.cohortByHolderShare.find((p) => p.holderPercentile === percentile) ??
          null
        : null;

    return {
      ok: true,
      capability,
      source: holdersResult.source,
      degraded: holdersResult.degraded || !buyFlow,
      reason: holdersResult.reason,
      attempts,
      data: {
        chain,
        chainName: displayChainName(chain),
        tokenAddress: address,
        totalHolders: holderData.totalHolders ?? null,
        circulatingSupply: holderData.circulatingSupply ?? null,
        holders: rows.slice(0, Math.min(limit, 40)),
        labels: holderData.labels ?? false,
        concentration,
        askedPercentile: percentile ?? null,
        askedPercentileResult: asked,
        buyFlow,
        summary: {
          meanHoldingTokens: concentration?.meanHoldingTokens ?? null,
          meanHoldingUsd: concentration?.meanHoldingUsd ?? null,
          meanHoldingPctOfSupply: concentration?.meanHoldingPctOfSupply ?? null,
          meanBuyUsd: buyFlow?.meanUsd ?? null,
          medianBuyUsd: buyFlow?.medianUsd ?? null,
        },
      },
    };
  }

  /**
   * Windowed DEX / who-bought-sold stats: volume split, mean/median buy & sell.
   * Maps user periods onto provider-capable windows and discloses effectiveWindow.
   */
  async tokenWindowStats(input: {
    chain: string;
    address: string;
    lookbackMinutes?: number;
    lookbackHours?: number;
    lookbackDays?: number;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  }): Promise<CapabilityResult> {
    const capability = 'token.window_stats';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 50);
    if (!address) return this.fail(capability, attempts, 'token address required');

    const window = resolveStatsWindow({
      lookbackMinutes: input.lookbackMinutes,
      lookbackHours: input.lookbackHours,
      lookbackDays: input.lookbackDays,
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
    });

    let buyVolumes: number[] = [];
    let buyAddresses: Array<string | null> = [];
    let sellVolumes: number[] = [];
    let sellAddresses: Array<string | null> = [];
    let tradeRows: Array<{
      side?: 'BUY' | 'SELL' | null;
      volumeUsd?: number | null;
      address?: string | null;
    }> = [];
    let providerSpotVolumeUsd: number | null = null;
    let primarySource: CapabilityResult['source'] = 'none';
    let anyOk = false;

    if (this.nansenGateway.isConfigured()) {
      const ctx = { activeToken: { address, chain } };
      const [bought, sold, trades, info] = await Promise.all([
        this.nansenGateway.call(
          'nansen_token_who_bought_sold',
          {
            tokenAddress: address,
            chain,
            buyOrSell: 'BUY',
            lookbackDays: window.lookbackDays,
            limit,
          },
          ctx,
        ),
        this.nansenGateway.call(
          'nansen_token_who_bought_sold',
          {
            tokenAddress: address,
            chain,
            buyOrSell: 'SELL',
            lookbackDays: window.lookbackDays,
            limit,
          },
          ctx,
        ),
        this.nansenGateway.call(
          'nansen_token_dex_trades',
          {
            tokenAddress: address,
            chain,
            lookbackDays: window.lookbackDays,
            limit,
          },
          ctx,
        ),
        this.nansenGateway.call(
          'nansen_token_info',
          {
            tokenAddress: address,
            chain,
            timeframe: window.spotTimeframe,
          },
          ctx,
        ),
      ]);

      if (bought.ok) {
        attempts.push({ source: 'nansen', ok: true });
        anyOk = true;
        primarySource = 'nansen';
        const extracted = this.extractSideVolumes(bought.data, 'BUY');
        buyVolumes = extracted.volumes;
        buyAddresses = extracted.addresses;
      } else {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: bought.error || 'who-bought unavailable',
        });
      }

      if (sold.ok) {
        attempts.push({ source: 'nansen', ok: true });
        anyOk = true;
        if (primarySource === 'none') primarySource = 'nansen';
        const extracted = this.extractSideVolumes(sold.data, 'SELL');
        sellVolumes = extracted.volumes;
        sellAddresses = extracted.addresses;
      } else {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: sold.error || 'who-sold unavailable',
        });
      }

      if (trades.ok) {
        attempts.push({ source: 'nansen', ok: true });
        anyOk = true;
        if (primarySource === 'none') primarySource = 'nansen';
        tradeRows = this.extractTradeVolumeRows(trades.data);
      } else {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: trades.error || 'dex trades unavailable',
        });
      }

      if (info.ok) {
        attempts.push({ source: 'nansen', ok: true });
        anyOk = true;
        if (primarySource === 'none') primarySource = 'nansen';
        providerSpotVolumeUsd = this.extractSpotVolumeUsd(info.data);
      } else {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: info.error || 'token info unavailable',
        });
      }
    } else {
      attempts.push({ source: 'nansen', ok: false, error: 'nansen not configured' });
    }

    if (!anyOk) {
      return this.fail(capability, attempts, 'Window stats unavailable');
    }

    const stats = buildWindowStats({
      buyVolumes,
      buyAddresses,
      sellVolumes,
      sellAddresses,
      tradeRows,
      providerSpotVolumeUsd,
      window,
    });

    const degraded =
      window.mapped ||
      (!stats.buy && !stats.sell) ||
      (stats.buy != null && stats.buy.sampleSize < 5) ||
      (stats.sell != null && stats.sell.sampleSize < 5);

    return {
      ok: true,
      capability,
      source: primarySource,
      degraded,
      reason: window.mapped
        ? 'Requested window mapped to nearest provider-capable range'
        : undefined,
      attempts,
      data: {
        chain,
        chainName: displayChainName(chain),
        tokenAddress: address,
        window,
        stats,
        summary: {
          meanBuyUsd: stats.buy?.meanUsd ?? null,
          medianBuyUsd: stats.buy?.medianUsd ?? null,
          meanSellUsd: stats.sell?.meanUsd ?? null,
          medianSellUsd: stats.sell?.medianUsd ?? null,
          buyVolumeUsd: stats.buy?.totalUsd ?? null,
          sellVolumeUsd: stats.sell?.totalUsd ?? null,
          sampleVolumeUsd: stats.sampleVolumeUsd,
          pctBuyVolume: stats.pctBuyVolume,
          pctSellVolume: stats.pctSellVolume,
          buyerCount: stats.buy?.uniqueWallets ?? stats.buy?.sampleSize ?? null,
          sellerCount: stats.sell?.uniqueWallets ?? stats.sell?.sampleSize ?? null,
          providerSpotVolumeUsd: stats.providerSpotVolumeUsd,
          spotTimeframe: window.spotTimeframe,
          effectiveWindow: window.effectiveLabel,
          requestedWindow: window.requestedLabel,
        },
      },
    };
  }

  private normalizeHolderRecord(row: Record<string, unknown>) {
    const address = String(row.address ?? row.Address ?? '').trim();
    const ownershipRaw = this.num(
      row.ownershipPct ??
        row.ownership_percentage ??
        row.ownership_pct ??
        row.amount_percentage ??
        row.share ??
        row.percent,
    );
    const ownershipPct =
      ownershipRaw != null && ownershipRaw <= 1 && ownershipRaw > 0
        ? ownershipRaw * 100
        : ownershipRaw;
    const labelRaw = row.label ?? row.address_label ?? row.Label ?? row.tags;
    const label = Array.isArray(labelRaw)
      ? labelRaw.map(String).join(', ')
      : typeof labelRaw === 'string'
        ? labelRaw
        : null;
    return {
      address,
      label,
      balance: this.num(row.balance ?? row.token_amount ?? row.amount_cur ?? row.Balance),
      balanceUsd: this.num(
        row.balanceUsd ?? row.value_usd ?? row.balance_usd ?? row.usd_value,
      ),
      ownershipPct,
    };
  }

  private async resolveHolderMeta(
    chain: string,
    address: string,
    attempts: Attempt[],
  ): Promise<{ totalHolders: number | null; circulatingSupply: number | null }> {
    let totalHolders: number | null = null;
    let circulatingSupply: number | null = null;

    if (this.nansenGateway.isConfigured()) {
      try {
        const info = await this.nansenGateway.call(
          'nansen_token_info',
          { tokenAddress: address, chain, timeframe: '1d' },
          {},
        );
        if (info.ok) {
          attempts.push({ source: 'nansen', ok: true });
          const parsed = this.extractTokenInfoMeta(info.data);
          totalHolders = parsed.totalHolders ?? totalHolders;
          circulatingSupply = parsed.circulatingSupply ?? circulatingSupply;
        } else {
          attempts.push({
            source: 'nansen',
            ok: false,
            error: info.error || 'token info miss',
          });
        }
      } catch (error) {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: error instanceof Error ? error.message : 'token info failed',
        });
      }
    }

    const goPlusId = this.goPlusChainId(chain);
    if (this.goplus.isConfigured() && goPlusId) {
      try {
        const security = await this.goplus.getTokenSecurity(goPlusId, address);
        attempts.push({ source: 'goplus', ok: true });
        const hc = this.num(security.normalized.holderCount);
        if (hc != null && hc > 0) {
          totalHolders = totalHolders ?? Math.floor(hc);
        }
      } catch (error) {
        attempts.push({
          source: 'goplus',
          ok: false,
          error: error instanceof Error ? error.message : 'security failed',
        });
      }
    }

    return { totalHolders, circulatingSupply };
  }

  private extractTokenInfoMeta(data: unknown): {
    totalHolders: number | null;
    circulatingSupply: number | null;
  } {
    if (!data || typeof data !== 'object') {
      return { totalHolders: null, circulatingSupply: null };
    }
    const root = data as Record<string, unknown>;
    const nested =
      root.data && typeof root.data === 'object'
        ? (root.data as Record<string, unknown>)
        : root;
    const spot =
      nested.spot_metrics && typeof nested.spot_metrics === 'object'
        ? (nested.spot_metrics as Record<string, unknown>)
        : nested;
    const details =
      nested.token_details && typeof nested.token_details === 'object'
        ? (nested.token_details as Record<string, unknown>)
        : nested;

    const totalHolders = this.num(
      spot.total_holders ?? spot.holders_count ?? nested.total_holders ?? nested.holders_count,
    );
    const circulatingSupply = this.num(
      details.circulating_supply ??
        details.circulatingSupply ??
        nested.circulating_supply ??
        nested.total_supply,
    );

    return {
      totalHolders: totalHolders != null && totalHolders > 0 ? Math.floor(totalHolders) : null,
      circulatingSupply:
        circulatingSupply != null && circulatingSupply > 0 ? circulatingSupply : null,
    };
  }

  private extractBuyVolumesUsd(data: unknown): number[] {
    return this.extractSideVolumes(data, 'BUY').volumes;
  }

  private extractSideVolumes(
    data: unknown,
    side: 'BUY' | 'SELL',
  ): { volumes: number[]; addresses: Array<string | null> } {
    const rows = this.asArrayData(data);
    const volumes: number[] = [];
    const addresses: Array<string | null> = [];
    for (const row of rows) {
      const v = this.num(
        side === 'BUY'
          ? (row.bought_volume_usd ??
              row.trade_volume_usd ??
              row.volume_usd ??
              row.trade_value_usd ??
              row.amount_usd)
          : (row.sold_volume_usd ??
              row.trade_volume_usd ??
              row.volume_usd ??
              row.trade_value_usd ??
              row.amount_usd),
      );
      if (v != null && v > 0) {
        volumes.push(v);
        const addr = String(row.address ?? row.wallet_address ?? row.trader_address ?? '').trim();
        addresses.push(addr || null);
      }
    }
    return { volumes, addresses };
  }

  private extractTradeVolumeRows(data: unknown): Array<{
    side?: 'BUY' | 'SELL' | null;
    volumeUsd?: number | null;
    address?: string | null;
  }> {
    const rows = this.asArrayData(data);
    const out: Array<{
      side?: 'BUY' | 'SELL' | null;
      volumeUsd?: number | null;
      address?: string | null;
    }> = [];
    for (const row of rows) {
      const volumeUsd = this.num(
        row.volume_usd ??
          row.trade_volume_usd ??
          row.amount_usd ??
          row.value_usd ??
          row.usd_value,
      );
      if (volumeUsd == null || volumeUsd <= 0) continue;
      const sideRaw = String(
        row.side ?? row.trade_side ?? row.buy_or_sell ?? row.action ?? '',
      )
        .trim()
        .toUpperCase();
      let side: 'BUY' | 'SELL' | null = null;
      if (sideRaw.includes('SELL') || sideRaw === 'S') side = 'SELL';
      else if (sideRaw.includes('BUY') || sideRaw === 'B') side = 'BUY';
      const address = String(
        row.address ?? row.trader_address ?? row.wallet_address ?? row.maker ?? '',
      ).trim();
      out.push({
        side,
        volumeUsd,
        address: address || null,
      });
    }
    return out;
  }

  private extractSpotVolumeUsd(data: unknown): number | null {
    if (!data || typeof data !== 'object') return null;
    const root = data as Record<string, unknown>;
    const nested =
      root.data && typeof root.data === 'object'
        ? (root.data as Record<string, unknown>)
        : root;
    const spot =
      nested.spot_metrics && typeof nested.spot_metrics === 'object'
        ? (nested.spot_metrics as Record<string, unknown>)
        : nested;
    return this.num(
      spot.volume_usd ??
        spot.volume ??
        spot.trading_volume_usd ??
        nested.volume_usd ??
        nested.volume,
    );
  }

  private num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const cleaned = value.replace(/[$,%\s]/g, '').replace(/,/g, '');
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  /**
   * Investigative "dev / early cluster" leads for a token.
   * Never asserts a single definitive developer — returns deployer (when known)
   * plus scored early-buyer / related candidates with confidence + signals.
   */
  async tokenDevLeads(input: {
    chain: string;
    address: string;
    limit?: number;
  }): Promise<CapabilityResult> {
    const capability = 'token.dev_leads';
    const attempts: Attempt[] = [];
    const chain = normalizeMoverChain(input.chain);
    const address = input.address.trim();
    const limit = Math.min(Math.max(input.limit ?? 8, 3), 12);
    if (!address) return this.fail(capability, attempts, 'token address required');

    type Lead = {
      address: string;
      role: 'deployer' | 'contract_owner' | 'early_buyer' | 'top_holder' | 'related_cluster';
      confidence: 'high' | 'medium' | 'low';
      score: number;
      signals: string[];
      label?: string | null;
      volumeUsd?: number | null;
      ownershipPct?: number | null;
    };

    const byAddr = new Map<string, Lead>();
    const upsert = (
      partial: Omit<Lead, 'score' | 'signals' | 'confidence'> & {
        score?: number;
        signal: string;
      },
    ) => {
      const key = partial.address.toLowerCase();
      if (!key || key === address.toLowerCase()) return;
      const existing = byAddr.get(key);
      if (existing) {
        existing.score += partial.score ?? 10;
        if (!existing.signals.includes(partial.signal)) existing.signals.push(partial.signal);
        if (partial.label && !existing.label) existing.label = partial.label;
        if (partial.volumeUsd != null) existing.volumeUsd = partial.volumeUsd;
        if (partial.ownershipPct != null) existing.ownershipPct = partial.ownershipPct;
        // Prefer stronger roles
        const rank = { deployer: 4, contract_owner: 3, related_cluster: 2, early_buyer: 2, top_holder: 1 };
        if (rank[partial.role] > rank[existing.role]) existing.role = partial.role;
        existing.confidence =
          existing.score >= 55 ? 'high' : existing.score >= 30 ? 'medium' : 'low';
        return;
      }
      const score = partial.score ?? 10;
      byAddr.set(key, {
        address: partial.address,
        role: partial.role,
        confidence: score >= 55 ? 'high' : score >= 30 ? 'medium' : 'low',
        score,
        signals: [partial.signal],
        label: partial.label ?? null,
        volumeUsd: partial.volumeUsd ?? null,
        ownershipPct: partial.ownershipPct ?? null,
      });
    };

    let deployer: Lead | null = null;
    let owner: Lead | null = null;
    let securityNotes: string[] = [];
    let primarySource: CapabilityResult['source'] = 'none';

    // 1) Security intel → creator / owner
    const goPlusChain = this.goPlusChainId(chain);
    if (this.goplus.isConfigured() && goPlusChain) {
      try {
        const sec = await this.goplus.getTokenSecurity(goPlusChain, address);
        attempts.push({ source: 'goplus', ok: true });
        primarySource = 'goplus';
        const n = sec.normalized;
        if (n.honeypotWithSameCreator && n.honeypotWithSameCreator !== '0') {
          securityNotes.push(`Same creator linked to ${n.honeypotWithSameCreator} prior honeypot token(s)`);
        }
        if (n.hiddenOwner === '1') securityNotes.push('Hidden owner flag present');
        if (n.canTakeBackOwnership === '1') securityNotes.push('Ownership can be taken back');

        if (n.creatorAddress) {
          const pct = this.parsePct(n.creatorPercent);
          upsert({
            address: n.creatorAddress,
            role: 'deployer',
            signal: 'Listed as contract creator / deployer',
            score: 50,
            ownershipPct: pct,
          });
          if (pct != null && pct > 0) {
            upsert({
              address: n.creatorAddress,
              role: 'deployer',
              signal: `Creator still holds ~${pct.toFixed(2)}%`,
              score: pct >= 5 ? 15 : 8,
              ownershipPct: pct,
            });
          }
        }
        if (n.ownerAddress && n.ownerAddress.toLowerCase() !== n.creatorAddress?.toLowerCase()) {
          upsert({
            address: n.ownerAddress,
            role: 'contract_owner',
            signal: 'Current contract owner',
            score: 35,
            ownershipPct: this.parsePct(n.ownerPercent),
          });
        }
        for (const h of n.topHolders ?? []) {
          const pct = this.parsePct(h.percent);
          if (!h.address || (pct != null && pct <= 0)) continue;
          if (/burn|dead|null|black.?hole/i.test(h.tag ?? '')) continue;
          upsert({
            address: h.address,
            role: 'top_holder',
            signal: h.tag ? `Top holder (${h.tag})` : 'Appears in top holders',
            score: pct != null && pct >= 5 ? 12 : 6,
            ownershipPct: pct,
            label: h.tag ?? null,
          });
        }
      } catch (error) {
        attempts.push({
          source: 'goplus',
          ok: false,
          error: error instanceof Error ? error.message : 'security failed',
        });
      }
    } else if (!this.goplus.isConfigured()) {
      attempts.push({ source: 'goplus', ok: false, error: 'security key missing' });
    } else {
      attempts.push({ source: 'goplus', ok: false, error: `unsupported chain: ${chain}` });
    }

    // 2) Holders board
    const holders = await this.tokenHolders({ chain, address, limit: 20 });
    attempts.push(...holders.attempts.map((a) => ({ ...a })));
    if (holders.ok && holders.data && typeof holders.data === 'object') {
      if (primarySource === 'none') primarySource = holders.source;
      const rows = (holders.data as { holders?: Array<Record<string, unknown>> }).holders ?? [];
      for (const row of rows.slice(0, 15)) {
        const addr = String(row.address ?? '').trim();
        if (!addr) continue;
        const pct =
          typeof row.ownershipPct === 'number'
            ? row.ownershipPct
            : this.parsePct(row.ownershipPct);
        const label =
          typeof row.label === 'string'
            ? row.label
            : Array.isArray(row.label)
              ? row.label.map(String).join(', ')
              : null;
        upsert({
          address: addr,
          role: 'top_holder',
          signal: label ? `Top holder · ${label}` : 'Top holder board',
          score: pct != null && pct >= 3 ? 10 : 5,
          ownershipPct: pct,
          label,
        });
      }
    }

    // 3) Recent buyers (cluster proxy when launch-time early buyers are unknown)
    if (this.nansenGateway.isConfigured()) {
      const buyers = await this.nansenGateway.call(
        'nansen_token_who_bought_sold',
        {
          tokenAddress: address,
          chain,
          buyOrSell: 'BUY',
          lookbackDays: 7,
          limit: 25,
        },
        { activeToken: { address, chain } },
      );
      if (buyers.ok) {
        attempts.push({ source: 'nansen', ok: true });
        if (primarySource === 'none') primarySource = 'nansen';
        for (const row of this.extractBuyerRows(buyers.data).slice(0, 20)) {
          upsert({
            address: row.address,
            role: 'early_buyer',
            signal: 'Notable buyer in the last ~7d (cluster proxy)',
            score: row.volumeUsd != null && row.volumeUsd >= 5_000 ? 18 : 12,
            volumeUsd: row.volumeUsd,
            label: row.label,
          });
        }
      } else {
        attempts.push({
          source: 'nansen',
          ok: false,
          error: buyers.error || 'buyer cluster failed',
        });
      }
    }

    // 4) Related cluster around deployer
    const creatorLead = [...byAddr.values()].find((l) => l.role === 'deployer');
    if (creatorLead && this.nansenGateway.isConfigured()) {
      const related = await this.nansenGateway.call(
        'nansen_address_related_wallets',
        { walletAddress: creatorLead.address, chain },
        { activeWallet: { address: creatorLead.address, chain } },
      );
      if (related.ok) {
        attempts.push({ source: 'nansen', ok: true });
        for (const row of this.extractRelatedRows(related.data).slice(0, 10)) {
          upsert({
            address: row.address,
            role: 'related_cluster',
            signal: 'Related to deployer / creator wallet',
            score: 16,
            label: row.label,
          });
        }
      }
    }

    // Finalize deployer / owner pointers
    for (const lead of byAddr.values()) {
      if (lead.role === 'deployer' && !deployer) deployer = { ...lead };
      if (lead.role === 'contract_owner' && !owner) owner = { ...lead };
    }

    // Boost wallets that are both early buyer AND top holder / related
    for (const lead of byAddr.values()) {
      const multi =
        lead.signals.filter((s) => /early|related|deployer|creator|top holder/i.test(s)).length >= 2;
      if (multi) {
        lead.score += 12;
        lead.signals.push('Multiple independent signals overlap');
        lead.confidence = lead.score >= 55 ? 'high' : lead.score >= 30 ? 'medium' : 'low';
      }
    }

    const candidates = [...byAddr.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ score: _score, ...rest }) => rest);

    if (!candidates.length && !deployer) {
      return this.fail(
        capability,
        attempts,
        'Could not assemble deployer or early-cluster leads for this token',
      );
    }

    const degraded = !deployer || attempts.some((a) => !a.ok);

    return {
      ok: true,
      capability,
      source: primarySource === 'none' ? 'goplus' : primarySource,
      degraded,
      reason: degraded
        ? 'Partial coverage — treat wallets as investigative leads, not confirmed developers'
        : undefined,
      attempts,
      data: {
        chain,
        tokenAddress: address,
        disclaimer:
          'These are investigative leads, not a definitive developer identity. Deployer may be a factory, mixer, or abandoned wallet. Always verify with cluster maps and funding paths.',
        deployer: deployer
          ? {
              address: deployer.address,
              confidence: deployer.confidence,
              signals: deployer.signals,
              ownershipPct: deployer.ownershipPct,
              label: deployer.label,
            }
          : null,
        owner: owner
          ? {
              address: owner.address,
              confidence: owner.confidence,
              signals: owner.signals,
              ownershipPct: owner.ownershipPct,
              label: owner.label,
            }
          : null,
        candidates,
        securityNotes,
        nextSteps: [
          'Open the Bubblemap for this token to inspect clusters visually',
          'Open wallet hubs for the top 2–3 candidates and check shared funders',
          'Run a graph path between deployer and early buyers when both exist',
          'Watchlist candidate wallets if they still hold or keep buying',
        ],
      },
    };
  }

  private parsePct(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value <= 1 ? value * 100 : value;
    }
    if (typeof value === 'string' && value.trim()) {
      const n = Number(value.replace('%', '').trim());
      if (!Number.isFinite(n)) return null;
      return n <= 1 ? n * 100 : n;
    }
    return null;
  }

  private extractBuyerRows(data: unknown): Array<{
    address: string;
    volumeUsd?: number | null;
    label?: string | null;
  }> {
    const rows = this.asArrayData(data);
    const out: Array<{ address: string; volumeUsd?: number | null; label?: string | null }> = [];
    for (const row of rows) {
      const address = String(
        row.address ?? row.trader_address ?? row.wallet_address ?? row.buyer_address ?? '',
      ).trim();
      if (!address) continue;
      const volume = Number(
        row.bought_volume_usd ?? row.volume_usd ?? row.trade_value_usd ?? row.amount_usd ?? NaN,
      );
      const labelRaw = row.address_label ?? row.label ?? row.labels;
      const label = Array.isArray(labelRaw)
        ? labelRaw.map(String).join(', ')
        : typeof labelRaw === 'string'
          ? labelRaw
          : null;
      out.push({
        address,
        volumeUsd: Number.isFinite(volume) ? volume : null,
        label,
      });
    }
    return out;
  }

  private extractRelatedRows(data: unknown): Array<{ address: string; label?: string | null }> {
    const rows = this.asArrayData(data);
    const out: Array<{ address: string; label?: string | null }> = [];
    for (const row of rows) {
      const address = String(
        row.address ?? row.related_address ?? row.wallet_address ?? row.counterparty_address ?? '',
      ).trim();
      if (!address) continue;
      const labelRaw = row.address_label ?? row.label ?? row.labels;
      const label = Array.isArray(labelRaw)
        ? labelRaw.map(String).join(', ')
        : typeof labelRaw === 'string'
          ? labelRaw
          : null;
      out.push({ address, label });
    }
    return out;
  }

  private asArrayData(data: unknown): Array<Record<string, unknown>> {
    if (!data) return [];
    if (Array.isArray(data)) {
      return data.filter((r) => r && typeof r === 'object') as Array<Record<string, unknown>>;
    }
    if (typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      for (const key of ['data', 'items', 'results', 'holders', 'related_wallets']) {
        const arr = obj[key];
        if (Array.isArray(arr)) {
          return arr.filter((r) => r && typeof r === 'object') as Array<Record<string, unknown>>;
        }
      }
    }
    return [];
  }

  private goPlusChainId(chain: string): string | undefined {
    const map: Record<string, string> = {
      ethereum: '1',
      bsc: '56',
      polygon: '137',
      arbitrum: '42161',
      base: '8453',
      optimism: '10',
      avalanche: '43114',
      fantom: '250',
    };
    return map[chain];
  }

  private fail(capability: string, attempts: Attempt[], error: string): CapabilityResult {
    this.logger.debug(`${capability} failed: ${error}`);
    return {
      ok: false,
      capability,
      source: 'none',
      degraded: true,
      attempts,
      data: null,
      error,
    };
  }
}
