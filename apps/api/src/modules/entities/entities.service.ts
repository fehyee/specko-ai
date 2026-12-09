import { Injectable, Logger } from '@nestjs/common';

import { CapabilityRouterService } from '../capabilities/capability-router.service';
import { ChartOhlcvService } from '../providers/chart-ohlcv/chart-ohlcv.service';
import { toGmgnChain } from '../providers/gmgn/gmgn-chains';
import { GmgnService, type GmgnRankItem } from '../providers/gmgn/gmgn.service';
import { GoPlusService } from '../providers/goplus/goplus.service';
import { NansenGatewayService } from '../providers/nansen/nansen-gateway.service';

export type ScreenerRow = {
  chain: string;
  address: string;
  symbol: string;
  name: string | null;
  logoUrl: string | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  priceUsd: number | null;
  /** Percent units (e.g. 12.5 = +12.5%), not fraction. */
  priceChangePct: number | null;
  priceChangePct5m: number | null;
  priceChangePct1h: number | null;
  priceChangePct6h: number | null;
  priceChangePct24h: number | null;
  volumeUsd: number | null;
  buyVolumeUsd: number | null;
  sellVolumeUsd: number | null;
  netflowUsd: number | null;
  traders: number | null;
  buyers: number | null;
  sellers: number | null;
  swaps: number | null;
  buys: number | null;
  sells: number | null;
  holders: number | null;
  smartMoneyCount: number | null;
  kolCount: number | null;
  whaleCount: number | null;
  specialEntityCount: number | null;
  fdvUsd: number | null;
  tokenAgeDays: number | null;
  exchange: string | null;
  launchpad: string | null;
  isHoneypot: boolean | null;
  isWashTrading: boolean | null;
  rugRatio: number | null;
  renounced: boolean | null;
  top10HolderRate: number | null;
  creatorAddress: string | null;
  creatorClose: boolean | null;
  launchpadStatus: string | null;
  /** Dev track: clean | mixed | serial | fresh */
  devRecord: 'clean' | 'mixed' | 'serial' | 'fresh' | null;
  devCreatedCount: number | null;
  devGraduatedCount: number | null;
  devGraduationRate: number | null;
  devDumpRate: number | null;
  devSegmentRug: number | null;
  devSegmentGraduated: number | null;
  devSegmentDead: number | null;
  source: 'rank' | 'screener';
};

const GOPLUS_CHAIN: Record<string, string> = {
  ethereum: '1',
  eth: '1',
  bsc: '56',
  binance: '56',
  polygon: '137',
  arbitrum: '42161',
  optimism: '10',
  base: '8453',
  avalanche: '43114',
};

/** Crypto tokens are younger than this; larger "ages" are almost always bad units. */
const MAX_TOKEN_AGE_DAYS = 365 * 20;

/**
 * Normalize provider age fields into real age-in-days.
 * Common bugs:
 * - Unix seconds / ms passed as open_timestamp
 * - `token_age_days` actually = days since Unix epoch (~20k → displays as "~56y")
 * - Unix seconds mistakenly stored as days
 */
function sanitizeTokenAgeDays(raw: number | null | undefined): number | null {
  if (raw == null || !Number.isFinite(raw) || raw < 0) return null;

  // Unix ms → age days
  if (raw > 1e12) {
    const days = (Date.now() - raw) / 86_400_000;
    return days >= 0 && days <= MAX_TOKEN_AGE_DAYS ? days : null;
  }

  // Unix seconds → age days
  if (raw > 1e9) {
    const days = (Date.now() / 1000 - raw) / 86_400;
    return days >= 0 && days <= MAX_TOKEN_AGE_DAYS ? days : null;
  }

  // Days since Unix epoch mistaken for age (~20_000 in 2025/26 → "~55–56y")
  const daysSinceEpoch = Date.now() / 86_400_000;
  if (raw > 5_000 && raw < daysSinceEpoch + 2) {
    const days = daysSinceEpoch - raw;
    return days >= 0 && days <= MAX_TOKEN_AGE_DAYS ? days : null;
  }

  if (raw > MAX_TOKEN_AGE_DAYS) return null;
  return raw;
}

function ageDaysFromOpenTimestamp(openTimestamp: number | null | undefined): number | null {
  if (openTimestamp == null || !Number.isFinite(openTimestamp) || openTimestamp <= 0) return null;
  const seconds = openTimestamp > 1e12 ? openTimestamp / 1000 : openTimestamp;
  if (seconds < 1e9) return null;
  return sanitizeTokenAgeDays(seconds);
}

@Injectable()
export class EntitiesService {
  private readonly logger = new Logger(EntitiesService.name);

  constructor(
    private readonly nansen: NansenGatewayService,
    private readonly gmgn: GmgnService,
    private readonly goPlus: GoPlusService,
    private readonly capabilities: CapabilityRouterService,
    private readonly chartOhlcv: ChartOhlcvService,
  ) {}

  async screenTokens(input: Record<string, unknown>) {
    // Board uses paid Nansen screener only. GMGN market-rank + per-row enrichment
    // burns free-tier rate limits and leaves empty Whales/Smart/Dev columns.
    if (!this.nansen.isConfigured()) {
      return {
        ok: false as const,
        error: 'Nansen is not configured',
        status: 0,
        items: [] as ScreenerRow[],
        pagination: null,
        fetchedAt: new Date().toISOString(),
      };
    }

    const result = await this.nansen.call('nansen_token_screener', input, {});
    if (!result.ok) {
      return {
        ok: false as const,
        error: result.error || `Screener failed (${result.status})`,
        status: result.status,
        items: [] as ScreenerRow[],
        pagination: null,
        fetchedAt: new Date().toISOString(),
      };
    }

    const raw = result.data as {
      data?: Array<Record<string, unknown>>;
      pagination?: Record<string, unknown>;
    };
    const items = (Array.isArray(raw?.data) ? raw.data : []).map((row) =>
      this.normalizeScreenerRow(row),
    );

    return {
      ok: true as const,
      items,
      pagination: raw?.pagination ?? null,
      fetchedAt: new Date().toISOString(),
      note: 'Live Nansen screener — only columns with data are shown.',
    };
  }

  /** @deprecated Kept for optional GMGN experiments; board path uses Nansen only. */
  private async screenTokensFromRank(input: Record<string, unknown>) {
    const chainsRaw = Array.isArray(input.chains)
      ? input.chains.map((c) => String(c).toLowerCase())
      : ['solana'];
    // Cap chains to avoid rate-limit bans from parallel fan-out.
    const chains = [...new Set(chainsRaw.filter((c) => toGmgnChain(c)))].slice(0, 2);
    if (!chains.length) {
      return {
        ok: false as const,
        error: 'No supported chains for market rank',
        items: [] as ScreenerRow[],
        pagination: null,
        fetchedAt: new Date().toISOString(),
      };
    }

    const interval = this.mapRankInterval(String(input.timeframe ?? '1h'));
    const limit = Math.min(Math.max(Number(input.limit) || 50, 1), 100);
    const perChain = Math.min(Math.max(Math.ceil(limit / chains.length), 10), 50);
    const traderType = String(input.traderType ?? 'all');
    const requestedOrder = traderType === 'trending' ? 'swaps' : String(input.orderBy ?? 'volume');
    const { orderBy, direction } = this.mapRankOrder(
      requestedOrder,
      String(input.orderDirection ?? 'DESC'),
      interval,
    );

    const results: Array<Awaited<ReturnType<GmgnService['getTrending']>>> = [];
    for (let i = 0; i < chains.length; i++) {
      if (i > 0) await sleep(250);
      results.push(
        await this.gmgn.getTrending({
          chain: chains[i]!,
          interval,
          limit: perChain,
          orderBy,
          direction,
        }),
      );
    }

    const items = results
      .flatMap((r) => r.items)
      .filter((row) => row.address)
      .map((row) => this.rankItemToScreenerRow(row, interval))
      .sort((a, b) => this.compareScreenerRows(a, b, orderBy, direction))
      .slice(0, limit);

    // No per-row GMGN enrichment on the board (rate-limit prone).
    const anyOk = results.some((r) => r.ok);
    return {
      ok: anyOk && items.length > 0,
      error: anyOk ? undefined : results.find((r) => r.error)?.error || 'empty rank',
      items,
      pagination: null,
      fetchedAt: new Date().toISOString(),
      note: `Live market rank · ${interval} window.`,
    };
  }

  private mapRankInterval(timeframe: string): string {
    const tf = timeframe.trim().toLowerCase();
    if (tf === '1m' || tf === '5m' || tf === '1h' || tf === '6h' || tf === '24h') return tf;
    if (tf === '10m') return '5m';
    if (tf === '7d' || tf === '30d') return '24h';
    return '1h';
  }

  private mapRankOrder(
    orderBy: string,
    orderDirection: string,
    interval: string,
  ): { orderBy: string; direction: 'asc' | 'desc' } {
    const dir = orderDirection.toUpperCase() === 'ASC' ? 'asc' : 'desc';
    switch (orderBy) {
      case 'market_cap_usd':
        return { orderBy: 'marketcap', direction: dir };
      case 'price_change':
        if (interval === '1m') return { orderBy: 'change1m', direction: dir };
        if (interval === '5m') return { orderBy: 'change5m', direction: dir };
        if (interval === '1h') return { orderBy: 'change1h', direction: dir };
        return { orderBy: 'change', direction: dir };
      case 'token_age_days':
        return { orderBy: 'creation_timestamp', direction: dir };
      case 'liquidity':
        return { orderBy: 'liquidity', direction: dir };
      case 'nof_traders':
      case 'swaps':
        return { orderBy: 'swaps', direction: dir };
      case 'volume':
      case 'buy_volume':
      case 'sell_volume':
      case 'netflow':
      default:
        return { orderBy: 'volume', direction: dir };
    }
  }

  private compareScreenerRows(
    a: ScreenerRow,
    b: ScreenerRow,
    orderBy: string,
    direction: 'asc' | 'desc',
  ) {
    const mul = direction === 'asc' ? 1 : -1;
    const pick = (row: ScreenerRow): number => {
      switch (orderBy) {
        case 'marketcap':
          return row.marketCapUsd ?? -Infinity;
        case 'change':
        case 'change1m':
        case 'change5m':
        case 'change1h':
          return row.priceChangePct ?? -Infinity;
        case 'creation_timestamp':
          return row.tokenAgeDays ?? Infinity;
        case 'liquidity':
          return row.liquidityUsd ?? -Infinity;
        case 'swaps':
          return row.swaps ?? -Infinity;
        case 'volume':
        default:
          return row.volumeUsd ?? -Infinity;
      }
    };
    return (pick(a) - pick(b)) * mul;
  }

  private rankItemToScreenerRow(row: GmgnRankItem, interval: string): ScreenerRow {
    const ageDays = ageDaysFromOpenTimestamp(row.openTimestamp);

    const changeForInterval = (key: string): number | null => {
      if (key === '5m') return row.changePct5m ?? (interval === '5m' ? row.changePct : null);
      if (key === '1h') return row.changePct1h ?? (interval === '1h' ? row.changePct : null);
      if (key === '6h') return row.changePct6h ?? (interval === '6h' ? row.changePct : null);
      if (key === '24h') return row.changePct24h ?? (interval === '24h' ? row.changePct : null);
      return null;
    };

    return {
      chain: row.chainId,
      address: row.address,
      symbol: row.symbol || '—',
      name: row.name,
      logoUrl: row.logoUrl,
      marketCapUsd: row.marketCapUsd,
      liquidityUsd: row.liquidityUsd,
      priceUsd: row.priceUsd,
      priceChangePct: row.changePct,
      priceChangePct5m: changeForInterval('5m'),
      priceChangePct1h: changeForInterval('1h'),
      priceChangePct6h: changeForInterval('6h'),
      priceChangePct24h: changeForInterval('24h'),
      volumeUsd: row.volumeUsd,
      buyVolumeUsd: null,
      sellVolumeUsd: null,
      netflowUsd: null,
      traders: null,
      buyers: null,
      sellers: null,
      swaps: row.swaps,
      buys: row.buys,
      sells: row.sells,
      holders: row.holdersCount,
      smartMoneyCount: row.smartMoneyCount,
      kolCount: row.kolCount,
      whaleCount: row.whaleCount,
      specialEntityCount: row.specialEntityCount,
      fdvUsd: row.marketCapUsd,
      tokenAgeDays: ageDays,
      exchange: row.exchange,
      launchpad: row.launchpad,
      isHoneypot: row.isHoneypot,
      isWashTrading: row.isWashTrading,
      rugRatio: row.rugRatio,
      renounced: row.renounced,
      top10HolderRate: row.top10HolderRate,
      creatorAddress: row.creatorAddress,
      creatorClose: row.creatorClose,
      launchpadStatus: row.launchpadStatus,
      devRecord: null,
      devCreatedCount: null,
      devGraduatedCount: null,
      devGraduationRate: null,
      devDumpRate: null,
      devSegmentRug: null,
      devSegmentGraduated: null,
      devSegmentDead: null,
      source: 'rank',
    };
  }

  async getTokenProfile(chain: string, address: string, range?: { from?: string; to?: string }) {
    const chainId = chain.trim().toLowerCase();
    const date = this.resolveDateRange(range, 1);
    const ctx = { activeToken: { address, chain: chainId } };
    const [info, flows, holdersCap, whoBought, tradersCap, gmgnInfo, gmgnSecurity] =
      await Promise.all([
        this.nansen.call('nansen_token_info', { timeframe: '1d' }, ctx),
        this.nansen.call('nansen_token_flow_intelligence', { timeframe: '1d' }, ctx),
        this.capabilities.tokenHolderAnalysis({
          chain: chainId,
          address,
          limit: 25,
          lookbackDays: 7,
          includeBuyFlow: false,
        }),
        this.nansen.call(
          'nansen_token_who_bought_sold',
          { buyOrSell: 'BUY', limit: 10, dateFrom: date.from, dateTo: date.to },
          ctx,
        ),
        this.gmgn.isConfigured()
          ? this.gmgn.getTokenTopTraders({ chain: chainId, tokenAddress: address, limit: 25 })
          : Promise.resolve({ ok: false as const, error: 'not configured', normalized: [], raw: null }),
        this.gmgn.isConfigured()
          ? this.gmgn.getTokenInfo(chainId, address)
          : Promise.resolve({ ok: false as const, data: null, error: 'not configured' }),
        this.gmgn.isConfigured()
          ? this.gmgn.getTokenSecurity(chainId, address)
          : Promise.resolve({ ok: false as const, data: null, error: 'not configured' }),
      ]);

    let security: unknown = null;
    const goPlusChain = GOPLUS_CHAIN[chainId];
    if (goPlusChain) {
      try {
        const sec = await this.goPlus.getTokenSecurity(goPlusChain, address);
        security = { provider: 'goplus', normalized: sec.normalized };
      } catch (error) {
        this.logger.warn(
          `Token security failed: ${error instanceof Error ? error.message : 'unknown'}`,
        );
        security = {
          error: error instanceof Error ? error.message : 'security lookup failed',
        };
      }
    }

    const symbol =
      this.extractSymbol(info.data) ??
      this.extractSymbol(gmgnInfo.ok ? gmgnInfo.data : null) ??
      null;
    const holdersPayload =
      holdersCap.ok && holdersCap.data
        ? {
            ok: true as const,
            status: 200,
            data: holdersCap.data,
            error: undefined as string | undefined,
          }
        : {
            ok: false as const,
            status: 0,
            data: null,
            error: holdersCap.error || 'Holders unavailable',
          };

    const tradersPayload =
      tradersCap.ok && tradersCap.normalized.length
        ? {
            ok: true as const,
            status: 200,
            data: {
              chain: chainId,
              tokenAddress: address,
              traders: tradersCap.normalized,
              labels: true,
            },
            error: undefined as string | undefined,
          }
        : {
            ok: false as const,
            status: 0,
            data: null,
            error: tradersCap.error || 'Traders unavailable',
          };

    return {
      chain: chainId,
      address,
      symbol,
      dateRange: date,
      info: this.wrapCall(info),
      flows: this.wrapCall(flows),
      holders: holdersPayload,
      traders: tradersPayload,
      whoBought: this.wrapCall(whoBought),
      security,
      marketMeta: gmgnInfo.ok ? { ok: true, data: gmgnInfo.data } : null,
      marketSecurity: gmgnSecurity.ok ? { ok: true, data: gmgnSecurity.data } : null,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTokenWhoBoughtSold(
    chain: string,
    address: string,
    input?: { from?: string; to?: string; buyOrSell?: string; limit?: number },
  ) {
    const chainId = chain.trim().toLowerCase();
    const date = this.resolveDateRange(input, 1);
    const result = await this.nansen.call(
      'nansen_token_who_bought_sold',
      {
        tokenAddress: address,
        chain: chainId,
        buyOrSell: input?.buyOrSell ?? 'BUY',
        limit: input?.limit ?? 25,
        dateFrom: date.from,
        dateTo: date.to,
      },
      {},
    );
    return {
      chain: chainId,
      address,
      dateRange: date,
      ...this.wrapCall(result),
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTokenHolders(chain: string, address: string, limit = 25) {
    const chainId = chain.trim().toLowerCase();
    const result = await this.capabilities.tokenHolderAnalysis({
      chain: chainId,
      address,
      limit,
      includeBuyFlow: false,
    });
    return {
      chain: chainId,
      address,
      ok: result.ok,
      status: result.ok ? 200 : 0,
      data: result.data,
      error: result.error,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTokenTraders(chain: string, address: string, limit = 25) {
    const chainId = chain.trim().toLowerCase();
    if (!this.gmgn.isConfigured()) {
      return {
        chain: chainId,
        address,
        ok: false,
        status: 0,
        data: null,
        error: 'Traders feed not configured',
        fetchedAt: new Date().toISOString(),
      };
    }
    const result = await this.gmgn.getTokenTopTraders({
      chain: chainId,
      tokenAddress: address,
      limit,
    });
    return {
      chain: chainId,
      address,
      ok: result.ok,
      status: result.ok ? 200 : 0,
      data: result.ok
        ? { traders: result.normalized, labels: true, tokenAddress: address, chain: chainId }
        : null,
      error: result.error,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getTokenOhlcv(
    chain: string,
    address: string,
    range?: { from?: string; to?: string; timeframe?: string },
  ) {
    const chainId = chain.trim().toLowerCase();
    const date = this.resolveDateRange(range, 7);
    const timeframe = this.resolveOhlcvTimeframe(range?.timeframe, date);
    const candles = await this.chartOhlcv.getCandles({
      chain: chainId,
      address,
      timeframe,
      from: date.from,
      to: date.to,
    });
    return {
      chain: chainId,
      address,
      dateRange: date,
      timeframe,
      ok: candles.length > 0,
      status: candles.length ? 200 : 0,
      error: candles.length ? null : 'No candles for this token',
      data: candles,
      fetchedAt: new Date().toISOString(),
    };
  }

  /** Pick a candle size that fits the requested window. */
  private resolveOhlcvTimeframe(
    requested: string | undefined,
    date: { from: string; to: string },
  ): string {
    const allowed = new Set(['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M']);
    if (requested && allowed.has(requested)) return requested;
    const fromMs = Date.parse(date.from);
    const toMs = Date.parse(date.to);
    const days =
      Number.isFinite(fromMs) && Number.isFinite(toMs)
        ? Math.max(1, Math.round((toMs - fromMs) / 86_400_000))
        : 7;
    if (days <= 1) return '15m';
    if (days <= 7) return '1h';
    if (days <= 30) return '4h';
    return '1d';
  }

  async getWalletProfile(chain: string, address: string, range?: { from?: string; to?: string }) {
    const chainId = chain.trim().toLowerCase();
    const date = this.resolveDateRange(range, 30);
    const ctx = { activeWallet: { address, chain: chainId } };
    const dateArgs = { dateFrom: date.from, dateTo: date.to };
    const [balances, pnlSummary, counterparties, related, dexTrades] = await Promise.all([
      this.nansen.call('nansen_address_balances', { limit: 25 }, ctx),
      this.nansen.call('nansen_wallet_pnl_summary', dateArgs, ctx),
      this.nansen.call('nansen_address_counterparties', { ...dateArgs, limit: 15 }, ctx),
      this.nansen.call('nansen_address_related_wallets', {}, ctx),
      this.nansen.call('nansen_address_dex_trades', { ...dateArgs, limit: 15 }, ctx),
    ]);

    let security: unknown = null;
    const goPlusChain = GOPLUS_CHAIN[chainId];
    if (goPlusChain) {
      try {
        const sec = await this.goPlus.getAddressSecurity(address, goPlusChain);
        security = { provider: 'goplus', normalized: sec.normalized };
      } catch (error) {
        security = {
          error: error instanceof Error ? error.message : 'security lookup failed',
        };
      }
    }

    return {
      chain: chainId,
      address,
      dateRange: date,
      balances: this.wrapCall(balances),
      pnlSummary: this.wrapCall(pnlSummary),
      counterparties: this.wrapCall(counterparties),
      related: this.wrapCall(related),
      dexTrades: this.wrapCall(dexTrades),
      security,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getWalletSection(
    chain: string,
    address: string,
    section: 'pnl-summary' | 'counterparties' | 'dex-trades',
    range?: { from?: string; to?: string },
  ) {
    const chainId = chain.trim().toLowerCase();
    const date = this.resolveDateRange(range, 30);
    const ctx = { activeWallet: { address, chain: chainId } };
    const dateArgs = { dateFrom: date.from, dateTo: date.to };

    const capability =
      section === 'pnl-summary'
        ? 'nansen_wallet_pnl_summary'
        : section === 'counterparties'
          ? 'nansen_address_counterparties'
          : 'nansen_address_dex_trades';

    const result = await this.nansen.call(
      capability,
      {
        ...dateArgs,
        limit: section === 'pnl-summary' ? undefined : 25,
      },
      ctx,
    );

    return {
      chain: chainId,
      address,
      section,
      dateRange: date,
      ...this.wrapCall(result),
      fetchedAt: new Date().toISOString(),
    };
  }

  /** Default last N days when from/to omitted or invalid. */
  private resolveDateRange(
    range: { from?: string; to?: string } | undefined,
    defaultDays: number,
  ): { from: string; to: string } {
    const isoDaysAgo = (days: number) =>
      new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const from =
      typeof range?.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(range.from.trim())
        ? range.from.trim()
        : isoDaysAgo(defaultDays);
    const to =
      typeof range?.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(range.to.trim())
        ? range.to.trim()
        : today;
    return from <= to ? { from, to } : { from: to, to: from };
  }

  private wrapCall(result: {
    ok: boolean;
    status: number;
    data: unknown;
    error?: string;
  }) {
    return {
      ok: result.ok,
      status: result.status,
      error: result.error ?? null,
      data: result.data,
    };
  }

  private extractSymbol(data: unknown): string | null {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    const nested = (obj.data ?? obj) as Record<string, unknown>;
    const symbol =
      nested.token_symbol ?? nested.symbol ?? (Array.isArray(obj.data) ? null : null);
    return typeof symbol === 'string' ? symbol : null;
  }

  private normalizeScreenerRow(row: Record<string, unknown>): ScreenerRow {
    const rawChange = this.num(row.price_change);
    // Nansen often returns fractions (−0.01 = −1%); normalize to percent.
    const priceChangePct =
      rawChange == null ? null : Math.abs(rawChange) <= 2 ? rawChange * 100 : rawChange;

    return {
      chain: String(row.chain ?? 'ethereum'),
      address: String(row.token_address ?? ''),
      symbol: String(row.token_symbol ?? '—'),
      name: null,
      logoUrl: null,
      marketCapUsd: this.num(row.market_cap_usd),
      liquidityUsd: this.num(row.liquidity),
      priceUsd: this.num(row.price_usd),
      priceChangePct,
      priceChangePct5m: null,
      priceChangePct1h: null,
      priceChangePct6h: null,
      priceChangePct24h: null,
      volumeUsd: this.num(row.volume),
      buyVolumeUsd: this.num(row.buy_volume),
      sellVolumeUsd: this.num(row.sell_volume),
      netflowUsd: this.num(row.netflow),
      traders: this.int(row.nof_traders),
      buyers: this.int(row.nof_buyers),
      sellers: this.int(row.nof_sellers),
      swaps: this.int(row.nof_buys) != null || this.int(row.nof_sells) != null
        ? (this.int(row.nof_buys) ?? 0) + (this.int(row.nof_sells) ?? 0)
        : null,
      buys: this.int(row.nof_buys),
      sells: this.int(row.nof_sells),
      holders: null,
      smartMoneyCount: null,
      kolCount: null,
      whaleCount: null,
      specialEntityCount: null,
      fdvUsd: this.num(row.fdv),
      tokenAgeDays: sanitizeTokenAgeDays(this.num(row.token_age_days)),
      exchange: null,
      launchpad: null,
      isHoneypot: null,
      isWashTrading: null,
      rugRatio: null,
      renounced: null,
      top10HolderRate: null,
      creatorAddress: null,
      creatorClose: null,
      launchpadStatus: null,
      devRecord: null,
      devCreatedCount: null,
      devGraduatedCount: null,
      devGraduationRate: null,
      devDumpRate: null,
      devSegmentRug: null,
      devSegmentGraduated: null,
      devSegmentDead: null,
      source: 'screener',
    };
  }

  private num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  private int(value: unknown): number | null {
    const n = this.num(value);
    return n == null ? null : Math.round(n);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
