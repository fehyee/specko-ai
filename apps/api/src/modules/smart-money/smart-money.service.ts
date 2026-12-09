import { Injectable } from '@nestjs/common';

import { NansenGatewayService } from '../providers/nansen/nansen-gateway.service';
import { NansenService } from '../providers/nansen/nansen.service';

export type SmartMoneyBoardRow = {
  rank: number;
  symbol: string;
  address: string;
  chainId: string;
  change24hPct?: number;
  valueUsd?: number;
  holdersCount?: number;
  marketCapUsd?: number;
  shareOfHoldingsPct?: number;
  tokenAgeDays?: number;
  sectors: string[];
  side: 'accumulating' | 'distributing' | 'flat';
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value.replace(/[$,%\s,]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function extractRows(data: unknown): Record<string, unknown>[] {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }
  const obj = asRecord(data);
  if (!obj) return [];
  for (const key of ['data', 'items', 'trades', 'results', 'netflows']) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
  }
  return [];
}

@Injectable()
export class SmartMoneyDeskService {
  constructor(
    private readonly nansen: NansenService,
    private readonly gateway: NansenGatewayService,
  ) {}

  async getBoard(input: {
    chains?: string[];
    orderBy?: 'balance_24h_percent_change' | 'value_usd' | 'holders_count';
    minHolders?: number;
    minChange24hPct?: number;
    minValueUsd?: number;
    limit?: number;
  }) {
    const result = await this.nansen.getSmartMoneyHoldings({
      chains: input.chains,
      orderBy: input.orderBy,
      minHolders: input.minHolders,
      minChange24hPct: input.minChange24hPct,
      minValueUsd: input.minValueUsd,
      limit: input.limit ?? 40,
    });

    const items: SmartMoneyBoardRow[] = result.normalized.map((row, index) => {
      const change = row.change24hPct;
      const side =
        change == null || !Number.isFinite(change)
          ? ('flat' as const)
          : change > 1
            ? ('accumulating' as const)
            : change < -1
              ? ('distributing' as const)
              : ('flat' as const);
      return {
        rank: index + 1,
        symbol: row.symbol,
        address: row.tokenAddress,
        chainId: row.chain,
        change24hPct: row.change24hPct,
        valueUsd: row.valueUsd,
        holdersCount: row.holdersCount,
        marketCapUsd: row.marketCapUsd,
        shareOfHoldingsPct: row.shareOfHoldingsPct,
        tokenAgeDays: row.tokenAgeDays,
        sectors: row.sectors,
        side,
      };
    });

    const accumulatingCount = items.filter((i) => i.side === 'accumulating').length;
    const distributingCount = items.filter((i) => i.side === 'distributing').length;
    const sectors = [...new Set(items.flatMap((i) => i.sectors))].sort();

    return {
      ok: !result.error || items.length > 0,
      error: result.error ?? null,
      title: 'Smart Money Desk',
      subtitle: 'Holdings · accumulation & distribution',
      signalCount: items.length,
      accumulatingCount,
      distributingCount,
      sectors,
      items,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getNetflows(chains?: string[], limit = 25) {
    const result = await this.gateway.call(
      'nansen_smart_money_netflows',
      {
        chains: chains?.length ? chains : ['ethereum', 'solana', 'base'],
        limit,
      },
      {},
      { clip: false },
    );
    const rows = extractRows(result.data).map((row, index) => this.normalizeFlowRow(row, index));
    return {
      ok: result.ok,
      status: result.status,
      error: result.error ?? null,
      items: rows,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getDexTrades(chains?: string[], limit = 25) {
    const result = await this.gateway.call(
      'nansen_smart_money_dex_trades',
      {
        chains: chains?.length ? chains : ['ethereum', 'solana', 'base'],
        limit,
      },
      {},
      { clip: false },
    );
    const rows = extractRows(result.data).map((row, index) => this.normalizeTradeRow(row, index));
    return {
      ok: result.ok,
      status: result.status,
      error: result.error ?? null,
      items: rows,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getPerpTrades(limit = 25) {
    const result = await this.gateway.call(
      'nansen_smart_money_perp_trades',
      { limit },
      {},
      { clip: false },
    );
    const rows = extractRows(result.data).map((row, index) => this.normalizePerpRow(row, index));
    return {
      ok: result.ok,
      status: result.status,
      error: result.error ?? null,
      items: rows,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getSignalPeek(chain: string, address: string) {
    const chainId = chain.trim().toLowerCase();
    const token = address.trim();
    const ctx = { activeToken: { address: token, chain: chainId } };
    const [holders, flows] = await Promise.all([
      this.gateway.call(
        'nansen_token_holders',
        { limit: 8, labelType: 'smart_money' },
        ctx,
        { clip: false },
      ),
      this.gateway.call(
        'nansen_token_flow_intelligence',
        { timeframe: '1d' },
        ctx,
        { clip: false },
      ),
    ]);

    return {
      chain: chainId,
      address: token,
      holders: {
        ok: holders.ok,
        status: holders.status,
        error: holders.error ?? null,
        data: holders.data,
      },
      flows: {
        ok: flows.ok,
        status: flows.status,
        error: flows.error ?? null,
        data: flows.data,
      },
      fetchedAt: new Date().toISOString(),
    };
  }

  private normalizeFlowRow(row: Record<string, unknown>, index: number) {
    const address =
      str(row.token_address) ||
      str(row.tokenAddress) ||
      str(row.address) ||
      `unknown-${index}`;
    return {
      id: `${str(row.chain) || 'ethereum'}:${address}:${index}`,
      symbol: str(row.token_symbol) || str(row.symbol) || shortAddr(address),
      address,
      chainId: (str(row.chain) || str(row.chainId) || 'ethereum').toLowerCase(),
      netflowUsd: num(
        row.net_flow_24h_usd ??
          row.netflow_usd ??
          row.netflowUsd ??
          row.netflow ??
          row.value_usd ??
          row.net_flow_7d_usd,
      ),
      inflowUsd: num(row.inflow_usd ?? row.inflowUsd ?? row.buy_volume_usd),
      outflowUsd: num(row.outflow_usd ?? row.outflowUsd ?? row.sell_volume_usd),
      traders: num(row.trader_count ?? row.nof_traders ?? row.traders ?? row.holders_count),
      netFlow1hUsd: num(row.net_flow_1h_usd),
      netFlow7dUsd: num(row.net_flow_7d_usd),
    };
  }

  private normalizeTradeRow(row: Record<string, unknown>, index: number) {
    const boughtAddress = str(row.token_bought_address);
    const soldAddress = str(row.token_sold_address);
    const boughtSymbol = str(row.token_bought_symbol);
    const soldSymbol = str(row.token_sold_symbol);
    const boughtIsNative = isNativeToken(boughtAddress, boughtSymbol);
    const soldIsNative = isNativeToken(soldAddress, soldSymbol);

    // Prefer the non-native leg as the signal token (SM swapping into/out of a coin).
    let address = boughtAddress || soldAddress || `unknown-${index}`;
    let symbol = boughtSymbol || soldSymbol || shortAddr(address);
    let side: 'buy' | 'sell' | 'trade' = 'trade';

    if (boughtAddress && !boughtIsNative) {
      address = boughtAddress;
      symbol = boughtSymbol || shortAddr(boughtAddress);
      side = 'buy';
    } else if (soldAddress && !soldIsNative) {
      address = soldAddress;
      symbol = soldSymbol || shortAddr(soldAddress);
      side = 'sell';
    } else if (boughtAddress && soldAddress) {
      address = soldAddress;
      symbol = `${soldSymbol || shortAddr(soldAddress)}→${boughtSymbol || shortAddr(boughtAddress)}`;
      side = 'trade';
    }

    return {
      id: `${str(row.transaction_hash) || str(row.tx_hash) || address}:${index}`,
      symbol,
      address,
      chainId: (str(row.chain) || str(row.chainId) || 'ethereum').toLowerCase(),
      side,
      valueUsd: num(
        row.trade_value_usd ??
          row.volume_usd ??
          row.value_usd ??
          row.amount_usd ??
          row.usd_value,
      ),
      trader:
        str(row.trader_address) ||
        str(row.wallet_address) ||
        str(row.trader_address_label),
      timestamp:
        str(row.block_timestamp) ||
        str(row.timestamp) ||
        str(row.time) ||
        str(row.datetime) ||
        null,
    };
  }

  private normalizePerpRow(row: Record<string, unknown>, index: number) {
    const symbol =
      str(row.token_symbol) ||
      str(row.symbol) ||
      str(row.coin) ||
      str(row.market) ||
      `PERP-${index}`;
    const sideRaw = (
      str(row.side) ||
      str(row.action) ||
      str(row.direction) ||
      ''
    ).toLowerCase();
    return {
      id: `${str(row.transaction_hash) || str(row.tx_hash) || str(row.id) || symbol}:${index}`,
      symbol,
      side:
        sideRaw.includes('short') || sideRaw.includes('sell')
          ? 'short'
          : sideRaw.includes('long') || sideRaw.includes('buy')
            ? 'long'
            : 'trade',
      valueUsd: num(
        row.value_usd ??
          row.size_usd ??
          row.notional_usd ??
          row.volume_usd ??
          row.trade_value_usd,
      ),
      trader:
        str(row.trader_address) ||
        str(row.address) ||
        str(row.wallet_address) ||
        str(row.trader_address_label),
      timestamp:
        str(row.block_timestamp) ||
        str(row.timestamp) ||
        str(row.time) ||
        str(row.datetime) ||
        null,
    };
  }
}

function isNativeToken(address: string | null, symbol: string | null) {
  if (symbol) {
    const s = symbol.toUpperCase();
    if (['ETH', 'WETH', 'SOL', 'WSOL', 'BNB', 'WBNB', 'MATIC', 'POL', 'AVAX'].includes(s)) {
      return true;
    }
  }
  if (!address) return false;
  const a = address.toLowerCase();
  return (
    a === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ||
    a === 'so11111111111111111111111111111111111111112' ||
    a === '0x0000000000000000000000000000000000000000'
  );
}

function shortAddr(address: string) {
  if (address.length < 10) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
