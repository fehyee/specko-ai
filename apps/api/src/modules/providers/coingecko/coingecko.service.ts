import { Injectable, Logger } from '@nestjs/common';

import type { MarketOverviewMetrics } from '../coinstats/coinstats.service';
import { chartCandle, sortCandles, type ChartCandle } from '../chart-ohlcv/chart-candle';

const COINGECKO_DEMO_BASE = 'https://api.coingecko.com/api/v3';
const COINGECKO_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

export type CoingeckoSearchCoin = {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  thumb?: string;
  large?: string;
};

export type CoingeckoCoinDetail = {
  id: string;
  name: string;
  symbol: string;
  marketCapUsd?: number;
  marketCapRank?: number | null;
  currentPriceUsd?: number;
  priceChange24hPct?: number;
  volume24hUsd?: number;
  image?: string;
  /** platform id → contract address */
  platforms: Record<string, string>;
};

export type CoingeckoSolanaTokenInfo = {
  address: string;
  name?: string;
  symbol?: string;
  imageUrl?: string;
  decimals?: number;
  gtScore?: number;
  holderCount?: number;
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
  attribution: 'CoinGecko';
};

export type CoingeckoTrendingPool = {
  name?: string;
  address?: string;
  dex?: string;
  baseTokenAddress?: string;
  baseTokenSymbol?: string;
  quoteTokenSymbol?: string;
  volumeUsd24h?: number;
  reserveUsd?: number;
  priceChange24hPct?: number;
  attribution: 'CoinGecko';
};

export type CoingeckoMegafilterPool = {
  name?: string;
  address?: string;
  dex?: string;
  baseTokenAddress?: string;
  baseTokenSymbol?: string;
  priceUsd?: number;
  marketCapUsd?: number;
  fdvUsd?: number;
  volumeUsd24h?: number;
  reserveUsd?: number;
  priceChangePct5m?: number;
  priceChangePct1h?: number;
  priceChangePct6h?: number;
  priceChangePct24h?: number;
  buys1h?: number;
  sells1h?: number;
  traders1h?: number;
  poolCreatedAt?: string;
  attribution: 'CoinGecko';
};

/**
 * CoinGecko Demo + Pro.
 * Long Tail / Specko: prefer COINGECKO_API_KEY (Pro Analyst) for Solana onchain endpoints.
 */
@Injectable()
export class CoingeckoService {
  private readonly logger = new Logger(CoingeckoService.name);

  private get proKey() {
    return (
      process.env.COINGECKO_API_KEY?.trim() ||
      process.env.COINGECKO_PRO_API_KEY?.trim() ||
      ''
    );
  }

  private get demoKey() {
    return process.env.COINGECKO_DEMO_API_KEY?.trim() ?? '';
  }

  private get usesPro() {
    return Boolean(this.proKey);
  }

  private get baseUrl() {
    return this.usesPro ? COINGECKO_PRO_BASE : COINGECKO_DEMO_BASE;
  }

  private get apiKey() {
    return this.proKey || this.demoKey;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.proKey) {
      headers['x-cg-pro-api-key'] = this.proKey;
    } else if (this.demoKey) {
      headers['x-cg-demo-api-key'] = this.demoKey;
    }
    return headers;
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  isProConfigured() {
    return Boolean(this.proKey);
  }

  async getGlobalMarkets(): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: MarketOverviewMetrics | null;
  }> {
    try {
      const response = await fetch(`${this.baseUrl}/global`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(12_000),
      });
      const raw = (await response.json()) as {
        data?: {
          total_market_cap?: { usd?: number };
          total_volume?: { usd?: number };
          market_cap_percentage?: { btc?: number };
          market_cap_change_percentage_24h_usd?: number;
        };
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko global unavailable (${response.status})`);
        return { provider: 'coingecko', raw, normalized: null };
      }

      const data = raw.data;
      return {
        provider: 'coingecko',
        raw,
        normalized: {
          marketCapUsd: data?.total_market_cap?.usd,
          volume24hUsd: data?.total_volume?.usd,
          btcDominancePct: data?.market_cap_percentage?.btc,
          marketCapChange24hPct: data?.market_cap_change_percentage_24h_usd,
        },
      };
    } catch (error) {
      this.logger.warn(
        `CoinGecko error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: null };
    }
  }

  async searchCoins(query: string): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoSearchCoin[];
  }> {
    const q = query.trim();
    if (!q) {
      return { provider: 'coingecko', raw: null, normalized: [] };
    }

    try {
      const response = await fetch(
        `${this.baseUrl}/search?query=${encodeURIComponent(q)}`,
        {
          headers: this.headers(),
          signal: AbortSignal.timeout(12_000),
        },
      );
      const raw = (await response.json()) as {
        coins?: Array<{
          id?: string;
          name?: string;
          symbol?: string;
          market_cap_rank?: number | null;
          thumb?: string;
          large?: string;
        }>;
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko search unavailable (${response.status})`);
        return { provider: 'coingecko', raw, normalized: [] };
      }

      const normalized = (raw.coins ?? [])
        .filter((coin) => coin.id && coin.symbol)
        .slice(0, 12)
        .map((coin) => ({
          id: coin.id!,
          name: coin.name || coin.id!,
          symbol: coin.symbol!.toUpperCase(),
          marketCapRank: coin.market_cap_rank ?? null,
          thumb: coin.thumb,
          large: coin.large,
        }));

      return { provider: 'coingecko', raw, normalized };
    } catch (error) {
      this.logger.warn(
        `CoinGecko search error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: [] };
    }
  }

  async getCoinDetail(id: string): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoCoinDetail | null;
  }> {
    try {
      const response = await fetch(
        `${this.baseUrl}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
        {
          headers: this.headers(),
          signal: AbortSignal.timeout(12_000),
        },
      );
      const raw = (await response.json()) as {
        id?: string;
        name?: string;
        symbol?: string;
        image?: { small?: string; thumb?: string };
        market_cap_rank?: number | null;
        market_data?: {
          market_cap?: { usd?: number };
          current_price?: { usd?: number };
          price_change_percentage_24h?: number;
          total_volume?: { usd?: number };
        };
        platforms?: Record<string, string | null | undefined>;
      };
      if (!response.ok || !raw.id) {
        this.logger.warn(`CoinGecko coin detail unavailable (${response.status}) for ${id}`);
        return { provider: 'coingecko', raw, normalized: null };
      }

      const platforms: Record<string, string> = {};
      for (const [platform, address] of Object.entries(raw.platforms ?? {})) {
        if (address?.trim()) platforms[platform] = address.trim();
      }

      return {
        provider: 'coingecko',
        raw,
        normalized: {
          id: raw.id,
          name: raw.name || raw.id,
          symbol: (raw.symbol || '').toUpperCase(),
          marketCapUsd: raw.market_data?.market_cap?.usd,
          marketCapRank: raw.market_cap_rank ?? null,
          currentPriceUsd: raw.market_data?.current_price?.usd,
          priceChange24hPct: raw.market_data?.price_change_percentage_24h,
          volume24hUsd: raw.market_data?.total_volume?.usd,
          image: raw.image?.small || raw.image?.thumb,
          platforms,
        },
      };
    } catch (error) {
      this.logger.warn(
        `CoinGecko coin detail error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: null };
    }
  }

  async getFearAndGreed(): Promise<{
    provider: 'alternative.me';
    raw: unknown;
    normalized: { value: number; label: string } | null;
  }> {
    try {
      const response = await fetch('https://api.alternative.me/fng/?limit=1', {
        signal: AbortSignal.timeout(10_000),
      });
      const raw = (await response.json()) as {
        data?: Array<{ value?: string; value_classification?: string }>;
      };
      const row = raw.data?.[0];
      const value = row?.value != null ? Number(row.value) : NaN;
      if (!response.ok || !Number.isFinite(value)) {
        return { provider: 'alternative.me', raw, normalized: null };
      }
      return {
        provider: 'alternative.me',
        raw,
        normalized: {
          value,
          label: row?.value_classification || 'Unknown',
        },
      };
    } catch (error) {
      this.logger.warn(
        `Fear & Greed error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'alternative.me', raw: null, normalized: null };
    }
  }

  /**
   * Solana token info via CoinGecko onchain API (Pro preferred).
   * Specko Long Tail delta — GT score, authorities, holders.
   */
  async getSolanaTokenInfo(address: string): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoSolanaTokenInfo | null;
  }> {
    const mint = address.trim();
    if (!mint) {
      return { provider: 'coingecko', raw: null, normalized: null };
    }
    try {
      const response = await fetch(
        `${this.baseUrl}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
        { headers: this.headers(), signal: AbortSignal.timeout(15_000) },
      );
      const raw = (await response.json()) as {
        data?: {
          attributes?: {
            address?: string;
            name?: string;
            symbol?: string;
            image_url?: string;
            decimals?: number;
            gt_score?: number;
            holders?: { count?: number };
            mint_authority?: string | null;
            freeze_authority?: string | null;
          };
        };
        error?: string;
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko Solana token info unavailable (${response.status})`);
        return { provider: 'coingecko', raw, normalized: null };
      }
      const attrs = raw.data?.attributes;
      return {
        provider: 'coingecko',
        raw,
        normalized: {
          address: attrs?.address || mint,
          name: attrs?.name,
          symbol: attrs?.symbol,
          imageUrl: attrs?.image_url,
          decimals: attrs?.decimals,
          gtScore: attrs?.gt_score,
          holderCount: attrs?.holders?.count,
          mintAuthority: attrs?.mint_authority ?? null,
          freezeAuthority: attrs?.freeze_authority ?? null,
          attribution: 'CoinGecko',
        },
      };
    } catch (error) {
      this.logger.warn(
        `CoinGecko Solana token info error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: null };
    }
  }

  /** Live Solana trending pools (CoinGecko onchain). */
  async getSolanaTrendingPools(limit = 10): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoTrendingPool[];
  }> {
    try {
      const response = await fetch(
        `${this.baseUrl}/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex`,
        { headers: this.headers(), signal: AbortSignal.timeout(15_000) },
      );
      const raw = (await response.json()) as {
        data?: Array<{
          attributes?: {
            name?: string;
            address?: string;
            volume_usd?: { h24?: string };
            reserve_in_usd?: string;
            price_change_percentage?: { h24?: string };
          };
          relationships?: {
            dex?: { data?: { id?: string } };
            base_token?: { data?: { id?: string } };
          };
        }>;
        included?: Array<{
          id?: string;
          type?: string;
          attributes?: { symbol?: string; address?: string; name?: string };
        }>;
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko trending pools unavailable (${response.status})`);
        return { provider: 'coingecko', raw, normalized: [] };
      }
      const included = new Map(
        (raw.included ?? []).map((row) => [row.id ?? '', row] as const),
      );
      const normalized = (raw.data ?? []).slice(0, Math.max(1, Math.min(limit, 25))).map((pool) => {
        const baseId = pool.relationships?.base_token?.data?.id;
        const base = baseId ? included.get(baseId) : undefined;
        const dexId = pool.relationships?.dex?.data?.id;
        return {
          name: pool.attributes?.name,
          address: pool.attributes?.address,
          dex: dexId?.replace(/^.*dex_/, '') || dexId,
          baseTokenAddress: base?.attributes?.address,
          baseTokenSymbol: base?.attributes?.symbol,
          volumeUsd24h: Number(pool.attributes?.volume_usd?.h24) || undefined,
          reserveUsd: Number(pool.attributes?.reserve_in_usd) || undefined,
          priceChange24hPct: Number(pool.attributes?.price_change_percentage?.h24) || undefined,
          attribution: 'CoinGecko' as const,
        };
      });
      return { provider: 'coingecko', raw, normalized };
    } catch (error) {
      this.logger.warn(
        `CoinGecko trending pools error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: [] };
    }
  }

  /**
   * Onchain pool megafilter (Pro). Default network solana; sort by volume / price change / age.
   */
  async getSolanaMegafilter(input?: {
    network?: string;
    sort?: string;
    minReserveUsd?: number;
    minVolumeUsd24h?: number;
    limit?: number;
  }): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoMegafilterPool[];
  }> {
    return this.getOnchainMegafilter({
      network: input?.network ?? 'solana',
      sort: input?.sort,
      minReserveUsd: input?.minReserveUsd,
      minVolumeUsd24h: input?.minVolumeUsd24h,
      limit: input?.limit,
    });
  }

  async getOnchainMegafilter(input?: {
    network?: string;
    sort?: string;
    minReserveUsd?: number;
    minVolumeUsd24h?: number;
    limit?: number;
  }): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: CoingeckoMegafilterPool[];
  }> {
    const network = ONCHAIN_NETWORK[input?.network?.trim().toLowerCase() ?? 'solana'] ?? 'solana';
    const limit = Math.max(1, Math.min(input?.limit ?? 30, 50));
    const minReserve = input?.minReserveUsd ?? 5_000;
    const minVolume = input?.minVolumeUsd24h ?? 1_000;
    const sort = input?.sort?.trim() || 'h24_volume_usd_desc';
    const qs = new URLSearchParams({
      networks: network,
      sort,
      page: '1',
      include: 'base_token,dex',
      reserve_in_usd_min: String(minReserve),
      h24_volume_usd_min: String(minVolume),
    });
    try {
      const response = await fetch(`${this.baseUrl}/onchain/pools/megafilter?${qs}`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(20_000),
      });
      const raw = (await response.json()) as {
        data?: Array<{
          attributes?: {
            name?: string;
            address?: string;
            base_token_price_usd?: string;
            market_cap_usd?: string | null;
            fdv_usd?: string;
            volume_usd?: { h24?: string; h1?: string };
            reserve_in_usd?: string;
            pool_created_at?: string;
            price_change_percentage?: {
              m5?: string;
              h1?: string;
              h6?: string;
              h24?: string;
            };
            transactions?: {
              h1?: { buys?: number; sells?: number; unique_traders?: number };
            };
          };
          relationships?: {
            dex?: { data?: { id?: string } };
            base_token?: { data?: { id?: string } };
          };
        }>;
        included?: Array<{
          id?: string;
          type?: string;
          attributes?: { symbol?: string; name?: string; address?: string; image_url?: string };
        }>;
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko megafilter unavailable (${response.status})`);
        return { provider: 'coingecko', raw, normalized: [] };
      }
      const included = new Map(
        (raw.included ?? []).map((row) => [row.id ?? '', row] as const),
      );
      const normalized = (raw.data ?? []).slice(0, limit).map((pool) => {
        const baseId = pool.relationships?.base_token?.data?.id;
        const base = baseId ? included.get(baseId) : undefined;
        const dexId = pool.relationships?.dex?.data?.id;
        const attrs = pool.attributes;
        const pct = attrs?.price_change_percentage;
        const tx1h = attrs?.transactions?.h1;
        return {
          name: attrs?.name ?? base?.attributes?.name,
          address: attrs?.address,
          dex: dexId,
          baseTokenAddress: base?.attributes?.address,
          baseTokenSymbol: base?.attributes?.symbol,
          priceUsd: numOrUndef(attrs?.base_token_price_usd),
          marketCapUsd: numOrUndef(attrs?.market_cap_usd),
          fdvUsd: numOrUndef(attrs?.fdv_usd),
          volumeUsd24h: numOrUndef(attrs?.volume_usd?.h24),
          reserveUsd: numOrUndef(attrs?.reserve_in_usd),
          priceChangePct5m: numOrUndef(pct?.m5),
          priceChangePct1h: numOrUndef(pct?.h1),
          priceChangePct6h: numOrUndef(pct?.h6),
          priceChangePct24h: numOrUndef(pct?.h24),
          buys1h: tx1h?.buys,
          sells1h: tx1h?.sells,
          traders1h: tx1h?.unique_traders,
          poolCreatedAt: attrs?.pool_created_at,
          attribution: 'CoinGecko' as const,
        };
      });
      return { provider: 'coingecko', raw, normalized };
    } catch (error) {
      this.logger.warn(
        `CoinGecko megafilter error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: [] };
    }
  }

  async getSolanaTokenPrice(address: string): Promise<{
    provider: 'coingecko';
    raw: unknown;
    normalized: {
      address: string;
      usd?: number;
      change24hPct?: number;
      attribution: 'CoinGecko';
    } | null;
  }> {
    const mint = address.trim();
    if (!mint) return { provider: 'coingecko', raw: null, normalized: null };
    try {
      const response = await fetch(
        `${this.baseUrl}/onchain/simple/networks/solana/token_price/${encodeURIComponent(mint)}?include_24hr_price_change=true`,
        { headers: this.headers(), signal: AbortSignal.timeout(12_000) },
      );
      const raw = (await response.json()) as {
        data?: {
          attributes?: {
            token_prices?: Record<string, string>;
            h24_price_change_percentage?: Record<string, string>;
          };
        };
      };
      if (!response.ok) {
        return { provider: 'coingecko', raw, normalized: null };
      }
      const priceRaw = raw.data?.attributes?.token_prices?.[mint];
      const changeRaw = raw.data?.attributes?.h24_price_change_percentage?.[mint];
      return {
        provider: 'coingecko',
        raw,
        normalized: {
          address: mint,
          usd: priceRaw != null ? Number(priceRaw) : undefined,
          change24hPct: changeRaw != null ? Number(changeRaw) : undefined,
          attribution: 'CoinGecko',
        },
      };
    } catch (error) {
      this.logger.warn(
        `CoinGecko Solana price error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coingecko', raw: null, normalized: null };
    }
  }

  /**
   * Primary chart path: CoinGecko Pro onchain token OHLCV (GeckoTerminal-backed networks).
   * Works for long-tail mints that are not listed as CoinGecko coins.
   */
  async getOnchainTokenOhlcv(input: {
    chain: string;
    address: string;
    timeframe: string;
    to?: string;
  }): Promise<ChartCandle[]> {
    if (!this.isConfigured()) return [];
    const network = ONCHAIN_NETWORK[input.chain.trim().toLowerCase()];
    const address = contractAddress(input.chain, input.address);
    if (!network || !address) return [];

    const frame = onchainOhlcvFrame(input.timeframe);
    const params = new URLSearchParams({
      aggregate: String(frame.aggregate),
      limit: String(frame.limit),
      currency: 'usd',
    });
    const before = beforeTimestamp(input.to);
    if (before) params.set('before_timestamp', String(before));

    try {
      const response = await fetch(
        `${this.baseUrl}/onchain/networks/${encodeURIComponent(network)}/tokens/${encodeURIComponent(address)}/ohlcv/${frame.timeframe}?${params}`,
        { headers: this.headers(), signal: AbortSignal.timeout(15_000) },
      );
      const raw = (await response.json()) as {
        data?: { attributes?: { ohlcv_list?: unknown[] } };
      };
      if (!response.ok) {
        this.logger.warn(`CoinGecko onchain OHLCV unavailable (${response.status})`);
        return [];
      }
      const list = raw.data?.attributes?.ohlcv_list ?? [];
      const candles = list
        .map((row) => {
          if (!Array.isArray(row) || row.length < 5) return null;
          const [time, open, high, low, close, volume] = row.map((value) => Number(value));
          return chartCandle(time, open, high, low, close, volume);
        })
        .filter((row): row is ChartCandle => row != null);
      return sortCandles(candles);
    } catch (error) {
      this.logger.warn(
        `CoinGecko onchain OHLCV error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }

  /** OHLC for a contract when CoinGecko has a listing. Buckets are coarser than the requested timeframe. */
  async getContractOhlc(input: {
    chain: string;
    address: string;
    timeframe: string;
  }): Promise<ChartCandle[]> {
    const platform = COINGECKO_PLATFORM[input.chain.trim().toLowerCase()];
    const address = contractAddress(input.chain, input.address);
    if (!platform || !address) return [];

    try {
      const lookup = await fetch(
        `${this.baseUrl}/coins/${encodeURIComponent(platform)}/contract/${encodeURIComponent(address)}`,
        { headers: this.headers(), signal: AbortSignal.timeout(12_000) },
      );
      const coin = (await lookup.json()) as { id?: string };
      if (!lookup.ok || !coin.id) return [];

      const days = coingeckoOhlcDays(input.timeframe);
      const response = await fetch(
        `${this.baseUrl}/coins/${encodeURIComponent(coin.id)}/ohlc?vs_currency=usd&days=${days}`,
        { headers: this.headers(), signal: AbortSignal.timeout(12_000) },
      );
      const raw = (await response.json()) as unknown;
      if (!response.ok || !Array.isArray(raw)) {
        this.logger.warn(`CoinGecko OHLC unavailable (${response.status})`);
        return [];
      }
      const candles = raw
        .map((row) => {
          if (!Array.isArray(row) || row.length < 5) return null;
          const [time, open, high, low, close] = row.map((value) => Number(value));
          return chartCandle(time, open, high, low, close);
        })
        .filter((row): row is ChartCandle => row != null);
      return sortCandles(candles);
    } catch (error) {
      this.logger.warn(
        `CoinGecko OHLC error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }
}

const COINGECKO_PLATFORM: Record<string, string> = {
  ethereum: 'ethereum',
  eth: 'ethereum',
  solana: 'solana',
  sol: 'solana',
  bsc: 'binance-smart-chain',
  bnb: 'binance-smart-chain',
  binance: 'binance-smart-chain',
  base: 'base',
  polygon: 'polygon-pos',
  matic: 'polygon-pos',
  arbitrum: 'arbitrum-one',
  optimism: 'optimistic-ethereum',
  avalanche: 'avalanche',
  avax: 'avalanche',
  fantom: 'fantom',
  cronos: 'cronos',
};

/** CoinGecko onchain network ids (Pro `/onchain/networks/...`). */
const ONCHAIN_NETWORK: Record<string, string> = {
  ethereum: 'eth',
  eth: 'eth',
  solana: 'solana',
  sol: 'solana',
  base: 'base',
  bsc: 'bsc',
  binance: 'bsc',
  bnb: 'bsc',
  arbitrum: 'arbitrum',
  polygon: 'polygon_pos',
  matic: 'polygon_pos',
  avalanche: 'avax',
  avax: 'avax',
  optimism: 'optimism',
  fantom: 'ftm',
  blast: 'blast',
  linea: 'linea',
  scroll: 'scroll',
  tron: 'tron',
  sui: 'sui',
};

function contractAddress(chain: string, address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return '';
  const key = chain.trim().toLowerCase();
  if (key === 'solana' || key === 'sol' || key === 'tron' || key === 'sui') return trimmed;
  return trimmed.toLowerCase();
}

function numOrUndef(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function onchainOhlcvFrame(timeframe: string): {
  timeframe: 'minute' | 'hour' | 'day';
  aggregate: number;
  limit: number;
} {
  switch (timeframe) {
    case '1m':
      return { timeframe: 'minute', aggregate: 1, limit: 1000 };
    case '5m':
      return { timeframe: 'minute', aggregate: 5, limit: 1000 };
    case '15m':
    case '30m':
      return { timeframe: 'minute', aggregate: 15, limit: 300 };
    case '4h':
      return { timeframe: 'hour', aggregate: 4, limit: 250 };
    case '1d':
    case '1w':
    case '1M':
      return { timeframe: 'day', aggregate: 1, limit: 200 };
    default:
      return { timeframe: 'hour', aggregate: 1, limit: 250 };
  }
}

function beforeTimestamp(to?: string): number | null {
  if (!to || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const end = Date.parse(`${to}T23:59:59Z`);
  if (!Number.isFinite(end)) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (to >= today) return null;
  return Math.floor(end / 1000) + 1;
}

function coingeckoOhlcDays(timeframe: string): 1 | 7 | 14 | 30 | 90 | 180 | 365 {
  switch (timeframe) {
    case '1m':
    case '5m':
    case '15m':
    case '30m':
      return 1;
    case '1h':
      return 7;
    case '4h':
      return 30;
    case '1d':
      return 90;
    case '1w':
    case '1M':
      return 365;
    default:
      return 7;
  }
}
