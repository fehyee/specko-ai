import { Injectable, Logger } from '@nestjs/common';

import { chartCandle, sortCandles, type ChartCandle } from '../chart-ohlcv/chart-candle';

export type BitqueryAddressProfile = {
  label?: string;
  txCount?: number;
  lastActive?: string;
};

/**
 * Lightweight address profile for chains Breadcrumbs may miss.
 * Prefer Breadcrumbs for EVM/BTC/SOL identity; this is a Solana activity fallback.
 */
@Injectable()
export class BitqueryService {
  private readonly logger = new Logger(BitqueryService.name);

  private get apiKey() {
    return process.env.BITQUERY_API_KEY?.trim() ?? '';
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  async getSolanaSignerProfile(address: string): Promise<{
    provider: 'bitquery';
    raw: unknown;
    normalized: BitqueryAddressProfile | null;
  }> {
    if (!this.apiKey) {
      return { provider: 'bitquery', raw: null, normalized: null };
    }

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const query = `{
      Solana {
        Transfers(
          limit: { count: 1 }
          orderBy: { descending: Block_Time }
          where: {
            Block: { Time: { since: "${since}" } }
            any: [
              { Transfer: { Sender: { is: "${address}" } } }
              { Transfer: { Receiver: { is: "${address}" } } }
            ]
          }
        ) {
          Block { Time }
          count
        }
      }
    }`;

    try {
      const response = await fetch('https://streaming.bitquery.io/graphql', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(12_000),
      });

      const raw = (await response.json()) as {
        data?: {
          Solana?: {
            Transfers?: Array<{ Block?: { Time?: string }; count?: number }>;
          };
        };
        errors?: Array<{ message?: string }>;
      };

      if (!response.ok || raw.errors?.length) {
        this.logger.warn(
          `Bitquery solana profile miss: ${raw.errors?.[0]?.message ?? response.status}`,
        );
        return { provider: 'bitquery', raw, normalized: null };
      }

      const row = raw.data?.Solana?.Transfers?.[0];
      if (!row) {
        return { provider: 'bitquery', raw, normalized: null };
      }

      return {
        provider: 'bitquery',
        raw,
        normalized: {
          lastActive: row.Block?.Time,
          txCount: typeof row.count === 'number' ? row.count : undefined,
        },
      };
    } catch (error) {
      this.logger.warn(
        `Bitquery error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'bitquery', raw: null, normalized: null };
    }
  }

  /** Recent unique Solana DEX signers — degraded smart-money fallback only. */
  async getActiveSolanaSigners(limit = 12): Promise<{
    provider: 'bitquery';
    raw: unknown;
    normalized: Array<{ address: string; label: string; volumeUsd?: number; symbol?: string }>;
  }> {
    if (!this.apiKey) {
      return { provider: 'bitquery', raw: null, normalized: [] };
    }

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

    try {
      const response = await fetch('https://streaming.bitquery.io/graphql', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(12_000),
      });

      const raw = (await response.json()) as {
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
        errors?: Array<{ message?: string }>;
      };

      if (!response.ok || raw.errors?.length) {
        this.logger.warn(
          `Bitquery active signers miss: ${raw.errors?.[0]?.message ?? response.status}`,
        );
        return { provider: 'bitquery', raw, normalized: [] };
      }

      const rows = raw.data?.Solana?.DEXTrades ?? [];
      const seen = new Set<string>();
      const normalized: Array<{
        address: string;
        label: string;
        volumeUsd?: number;
        symbol?: string;
      }> = [];

      for (const row of rows) {
        const signer = row.Transaction?.Signer?.trim();
        if (!signer || seen.has(signer)) continue;
        seen.add(signer);
        const usd = Number(row.Trade?.Buy?.AmountInUSD ?? 0);
        const symbol = row.Trade?.Buy?.Currency?.Symbol || row.Trade?.Sell?.Currency?.Symbol;
        const label =
          signer.length > 12 ? `${signer.slice(0, 4)}…${signer.slice(-4)}` : signer;
        normalized.push({
          address: signer,
          label,
          volumeUsd: Number.isFinite(usd) && usd > 0 ? usd : undefined,
          symbol,
        });
        if (normalized.length >= limit) break;
      }

      return { provider: 'bitquery', raw, normalized };
    } catch (error) {
      this.logger.warn(
        `Bitquery active signers error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'bitquery', raw: null, normalized: [] };
    }
  }

  /**
   * Top ERC-20 / EVM token holders by current balance (failover when Nansen fails).
   */
  async getEvmTokenHolders(input: {
    tokenAddress: string;
    chain?: string;
    limit?: number;
  }): Promise<{
    provider: 'bitquery';
    ok: boolean;
    error?: string;
    raw: unknown;
    normalized: Array<{ address: string; balance: number | null; symbol?: string }>;
  }> {
    if (!this.apiKey) {
      return {
        provider: 'bitquery',
        ok: false,
        error: 'BITQUERY_API_KEY is not configured',
        raw: null,
        normalized: [],
      };
    }

    const limit = Math.min(Math.max(input.limit ?? 10, 1), 25);
    const token = input.tokenAddress.trim();
    const network = this.bitqueryNetwork(input.chain);

    const query = `{
      EVM(network: ${network}) {
        TokenHolders(
          limit: { count: ${limit} }
          orderBy: { descending: Balance }
          where: { Currency: { SmartContract: { is: "${token}" } } }
        ) {
          Holder { Address }
          Balance
          Currency { Symbol }
        }
      }
    }`;

    try {
      const response = await fetch('https://streaming.bitquery.io/graphql', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(20_000),
      });

      const raw = (await response.json()) as {
        data?: {
          EVM?: {
            TokenHolders?: Array<{
              Holder?: { Address?: string };
              Balance?: number | string;
              Currency?: { Symbol?: string };
            }>;
          };
        };
        errors?: Array<{ message?: string }>;
      };

      if (!response.ok || raw.errors?.length) {
        const message = raw.errors?.[0]?.message ?? `HTTP ${response.status}`;
        this.logger.warn(`Bitquery token holders miss: ${message}`);
        return { provider: 'bitquery', ok: false, error: message, raw, normalized: [] };
      }

      const rows = raw.data?.EVM?.TokenHolders ?? [];
      const normalized = rows
        .map((row) => {
          const address = row.Holder?.Address?.trim() ?? '';
          const balanceNum = Number(row.Balance);
          return {
            address,
            balance: Number.isFinite(balanceNum) ? balanceNum : null,
            symbol: row.Currency?.Symbol,
          };
        })
        .filter((row) => row.address);

      return { provider: 'bitquery', ok: true, raw, normalized };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Bitquery token holders error: ${message}`);
      return { provider: 'bitquery', ok: false, error: message, raw: null, normalized: [] };
    }
  }

  async getTokenOhlcv(input: {
    chain: string;
    address: string;
    timeframe: string;
    from?: string;
    to?: string;
  }): Promise<ChartCandle[]> {
    if (!this.apiKey) return [];
    const chain = input.chain.trim().toLowerCase();
    const address = input.address.trim();
    const interval = bitqueryInterval(input.timeframe);
    const since = input.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from) ? `${input.from}T00:00:00Z` : null;
    const till =
      input.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to)
        ? `${input.to}T23:59:59Z`
        : new Date().toISOString();
    if (!since) return [];

    const evm = BITQUERY_EVM[chain];
    if (evm) {
      if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return [];
      return this.queryEvmOhlcv(evm, address, interval, since, till);
    }
    if (chain === 'solana' || chain === 'sol') {
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return [];
      return this.querySolanaOhlcv(address, interval, since, till);
    }
    return [];
  }

  private async queryEvmOhlcv(
    network: string,
    address: string,
    interval: { count: number; unit: string },
    since: string,
    till: string,
  ): Promise<ChartCandle[]> {
    const query = `query ($address: String!, $since: DateTime, $till: DateTime) {
      EVM(network: ${network}) {
        DEXTradeByTokens(
          limit: { count: 500 }
          orderBy: { ascending: Block_Time }
          where: {
            Trade: { Currency: { SmartContract: { is: $address } } }
            Block: { Time: { since: $since, till: $till } }
          }
        ) {
          Block { Time(interval: { count: ${interval.count}, in: ${interval.unit} }) }
          Trade {
            open: PriceInUSD(minimum: Block_Number)
            high: PriceInUSD(maximum: Trade_PriceInUSD)
            low: PriceInUSD(minimum: Trade_PriceInUSD)
            close: PriceInUSD(maximum: Block_Number)
          }
          volumeUsd: sum(of: Trade_Side_AmountInUSD)
        }
      }
    }`;
    const json = await this.graphql<{
      EVM?: { DEXTradeByTokens?: BitqueryOhlcRow[] };
    }>(query, { address, since, till });
    return sortCandles(mapBitqueryRows(json?.EVM?.DEXTradeByTokens));
  }

  private async querySolanaOhlcv(
    address: string,
    interval: { count: number; unit: string },
    since: string,
    till: string,
  ): Promise<ChartCandle[]> {
    const query = `query ($address: String!, $since: DateTime, $till: DateTime) {
      Solana {
        DEXTradeByTokens(
          limit: { count: 500 }
          orderBy: { ascending: Block_Time }
          where: {
            Trade: { Currency: { MintAddress: { is: $address } } }
            Block: { Time: { since: $since, till: $till } }
          }
        ) {
          Block { Time(interval: { count: ${interval.count}, in: ${interval.unit} }) }
          Trade {
            open: PriceInUSD(minimum: Block_Slot)
            high: PriceInUSD(maximum: Trade_PriceInUSD)
            low: PriceInUSD(minimum: Trade_PriceInUSD)
            close: PriceInUSD(maximum: Block_Slot)
          }
          volumeUsd: sum(of: Trade_Side_AmountInUSD)
        }
      }
    }`;
    const json = await this.graphql<{
      Solana?: { DEXTradeByTokens?: BitqueryOhlcRow[] };
    }>(query, { address, since, till });
    return sortCandles(mapBitqueryRows(json?.Solana?.DEXTradeByTokens));
  }

  private async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
    try {
      const response = await fetch('https://streaming.bitquery.io/graphql', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(12_000),
      });
      const raw = (await response.json()) as { data?: T; errors?: Array<{ message?: string }> };
      if (!response.ok || raw.errors?.length) {
        this.logger.warn(`Bitquery candles miss: ${raw.errors?.[0]?.message ?? response.status}`);
        return null;
      }
      return raw.data ?? null;
    } catch (error) {
      this.logger.warn(`Bitquery candles error: ${error instanceof Error ? error.message : 'unknown'}`);
      return null;
    }
  }

  private bitqueryNetwork(chain?: string): string {
    switch ((chain ?? 'ethereum').toLowerCase()) {
      case 'bsc':
      case 'bnb':
        return 'bsc';
      case 'polygon':
      case 'matic':
        return 'matic';
      case 'arbitrum':
        return 'arbitrum';
      case 'base':
        return 'base';
      case 'optimism':
        return 'optimism';
      case 'robinhood':
      case 'hood':
      case 'rh':
        // No Bitquery network for Robinhood — callers must skip this path
        throw new Error('Bitquery does not support Robinhood chain');
      default:
        return 'eth';
    }
  }
}

const BITQUERY_EVM: Record<string, string> = {
  ethereum: 'eth',
  eth: 'eth',
  bsc: 'bsc',
  bnb: 'bsc',
  binance: 'bsc',
  polygon: 'matic',
  matic: 'matic',
  arbitrum: 'arbitrum',
  base: 'base',
  optimism: 'optimism',
};

type BitqueryOhlcRow = {
  Block?: { Time?: string };
  Trade?: { open?: number | string; high?: number | string; low?: number | string; close?: number | string };
  volumeUsd?: number | string;
};

function bitqueryInterval(timeframe: string): { count: number; unit: 'minutes' | 'hours' | 'days' } {
  switch (timeframe) {
    case '1m':
      return { count: 1, unit: 'minutes' };
    case '5m':
      return { count: 5, unit: 'minutes' };
    case '15m':
      return { count: 15, unit: 'minutes' };
    case '30m':
      return { count: 30, unit: 'minutes' };
    case '4h':
      return { count: 4, unit: 'hours' };
    case '1d':
      return { count: 1, unit: 'days' };
    case '1w':
      return { count: 7, unit: 'days' };
    default:
      return { count: 1, unit: 'hours' };
  }
}

function mapBitqueryRows(rows: BitqueryOhlcRow[] | undefined): ChartCandle[] {
  if (!rows?.length) return [];
  return rows
    .map((row) => {
      const time = row.Block?.Time ? Date.parse(row.Block.Time) / 1000 : NaN;
      const open = Number(row.Trade?.open);
      const high = Number(row.Trade?.high);
      const low = Number(row.Trade?.low);
      const close = Number(row.Trade?.close);
      const volume = Number(row.volumeUsd);
      return chartCandle(time, open, high, low, close, volume);
    })
    .filter((row): row is ChartCandle => row != null);
}
