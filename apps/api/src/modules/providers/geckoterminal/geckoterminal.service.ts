import { Injectable, Logger } from '@nestjs/common';

import { chartCandle, sortCandles, type ChartCandle } from '../chart-ohlcv/chart-candle';

const GECKO_NETWORK: Record<string, string> = {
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
  cronos: 'cro',
  linea: 'linea',
  scroll: 'scroll',
  blast: 'blast',
  ton: 'ton',
  tron: 'tron',
  sui: 'sui',
  near: 'near',
};

const BASE = 'https://api.geckoterminal.com/api/v2';

@Injectable()
export class GeckoterminalService {
  private readonly logger = new Logger(GeckoterminalService.name);
  private readonly poolCache = new Map<string, { expiresAt: number; pool: string | null }>();

  supports(chain: string): boolean {
    return Boolean(GECKO_NETWORK[chain.trim().toLowerCase()]);
  }

  async getTokenOhlcv(input: {
    chain: string;
    address: string;
    timeframe: string;
    to?: string;
  }): Promise<ChartCandle[]> {
    const network = GECKO_NETWORK[input.chain.trim().toLowerCase()];
    const address = tokenAddress(input.chain, input.address);
    if (!network || !address) return [];

    const frame = geckoFrame(input.timeframe);
    const pool = await this.topPool(network, address);
    if (!pool) return [];

    const params = new URLSearchParams({
      aggregate: String(frame.aggregate),
      limit: String(frame.limit),
      currency: 'usd',
    });
    const before = beforeTimestamp(input.to);
    if (before) params.set('before_timestamp', String(before));

    try {
      const response = await fetch(
        `${BASE}/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(pool)}/ohlcv/${frame.timeframe}?${params}`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) },
      );
      const raw = (await response.json()) as {
        data?: { attributes?: { ohlcv_list?: unknown[] } };
      };
      if (!response.ok) {
        this.logger.warn(`GeckoTerminal candles unavailable (${response.status})`);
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
        `GeckoTerminal candles error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }

  private async topPool(network: string, address: string): Promise<string | null> {
    const key = `${network}:${address}`;
    const cached = this.poolCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.pool;

    try {
      const response = await fetch(
        `${BASE}/networks/${encodeURIComponent(network)}/tokens/${encodeURIComponent(address)}/pools?page=1`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) },
      );
      const raw = (await response.json()) as {
        data?: Array<{ id?: string; attributes?: { address?: string } }>;
      };
      const first = raw.data?.[0];
      const pool =
        first?.attributes?.address?.trim() ||
        (typeof first?.id === 'string' ? first.id.split('_').slice(1).join('_') : '');
      const value = pool || null;
      this.poolCache.set(key, { expiresAt: Date.now() + 5 * 60_000, pool: value });
      return value;
    } catch (error) {
      this.logger.warn(
        `GeckoTerminal pools error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return null;
    }
  }
}

function tokenAddress(chain: string, address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return '';
  const key = chain.trim().toLowerCase();
  if (key === 'solana' || key === 'sol' || key === 'ton' || key === 'tron' || key === 'sui' || key === 'near') {
    return trimmed;
  }
  return trimmed.toLowerCase();
}

function geckoFrame(timeframe: string): { timeframe: 'minute' | 'hour' | 'day'; aggregate: number; limit: number } {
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
