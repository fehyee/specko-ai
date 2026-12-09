import { Injectable, Logger } from '@nestjs/common';

import { NansenGatewayService } from './nansen-gateway.service';

export type NansenSmartMoneyHolding = {
  chain: string;
  tokenAddress: string;
  symbol: string;
  sectors: string[];
  valueUsd?: number;
  change24hPct?: number;
  holdersCount: number;
  shareOfHoldingsPct?: number;
  tokenAgeDays: number;
  marketCapUsd?: number;
};

export type NansenTokenHolder = {
  address: string;
  label?: string | null;
  balance?: number | null;
  balanceUsd?: number | null;
  ownershipPct?: number | null;
  change24h?: number | null;
  change7d?: number | null;
  change30d?: number | null;
};

type NansenHoldingsApiRow = {
  chain?: string;
  token_address?: string;
  token_symbol?: string;
  token_sectors?: string[];
  value_usd?: number | null;
  balance_24h_percent_change?: number | null;
  holders_count?: number;
  share_of_holdings_percent?: number | null;
  token_age_days?: number;
  market_cap_usd?: number | null;
};

type NansenHolderApiRow = {
  address?: string;
  Address?: string;
  label?: string | null;
  Label?: string | null;
  address_label?: string | null;
  balance?: number | string | null;
  Balance?: number | string | null;
  token_amount?: number | string | null;
  balance_usd?: number | string | null;
  Balance_USD?: number | string | null;
  value_usd?: number | string | null;
  ownership_pct?: number | string | null;
  ownership_percent?: number | string | null;
  ownership_percentage?: number | string | null;
  'Ownership %'?: number | string | null;
  balance_change_24h?: number | string | null;
  balance_change_7d?: number | string | null;
  balance_change_30d?: number | string | null;
};

/**
 * Typed helpers on top of NansenGatewayService for Dashboard + Ask failover paths.
 * Prefer the gateway catalog for new Ask capabilities.
 */
@Injectable()
export class NansenService {
  private readonly logger = new Logger(NansenService.name);

  constructor(private readonly gateway: NansenGatewayService) {}

  isConfigured() {
    return this.gateway.isConfigured();
  }

  async searchToken(query: string, chain = 'solana'): Promise<{
    provider: 'nansen';
    raw: unknown;
    normalized: {
      query: string;
      chain: string;
      results: Array<Record<string, unknown>>;
    };
  }> {
    const result = await this.gateway.call(
      'nansen_search',
      { query, chain, resultType: 'token' },
      {},
    );

    if (!result.ok) {
      this.logger.warn(`Nansen search unavailable (${result.status}): ${result.error}`);
      return {
        provider: 'nansen',
        raw: result.data ?? { status: result.status, error: result.error },
        normalized: { query, chain, results: [] },
      };
    }

    const raw = result.data as { results?: Array<Record<string, unknown>> };
    return {
      provider: 'nansen',
      raw,
      normalized: {
        query,
        chain,
        results: raw?.results ?? [],
      },
    };
  }

  /**
   * Top token holders (Token God Mode) via gateway.
   */
  async getTokenTopHolders(input: {
    chain: string;
    tokenAddress: string;
    limit?: number;
    labelType?: 'all_holders' | 'whale' | 'smart_money' | 'exchange' | 'public_figure';
  }): Promise<{
    provider: 'nansen';
    ok: boolean;
    status?: number;
    error?: string;
    raw: unknown;
    normalized: NansenTokenHolder[];
  }> {
    const limit = Math.min(Math.max(input.limit ?? 10, 1), 25);
    const result = await this.gateway.call(
      'nansen_token_holders',
      {
        tokenAddress: input.tokenAddress.trim(),
        chain: (input.chain || 'ethereum').toLowerCase(),
        limit,
        labelType: input.labelType ?? 'all_holders',
      },
      {},
    );

    if (!result.ok) {
      const hint = result.error || `Holders unavailable (HTTP ${result.status})`;
      return {
        provider: 'nansen',
        ok: false,
        status: result.status,
        error: hint,
        raw: result.data,
        normalized: [],
      };
    }

    const rows = this.extractHolderRows(result.data).slice(0, limit);
    const normalized = rows
      .map((row) => this.normalizeHolderRow(row))
      .filter((row): row is NansenTokenHolder => Boolean(row?.address));

    return {
      provider: 'nansen',
      ok: true,
      status: result.status,
      raw: result.data,
      normalized,
    };
  }

  private extractHolderRows(raw: unknown): NansenHolderApiRow[] {
    if (!raw || typeof raw !== 'object') return [];
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as NansenHolderApiRow[];
    if (Array.isArray(obj.holders)) return obj.holders as NansenHolderApiRow[];
    if (Array.isArray(obj.results)) return obj.results as NansenHolderApiRow[];
    if (Array.isArray(raw)) return raw as NansenHolderApiRow[];
    return [];
  }

  private normalizeHolderRow(row: NansenHolderApiRow): NansenTokenHolder | null {
    const address = String(row.address ?? row.Address ?? '').trim();
    if (!address) return null;
    const ownership = this.num(
      row.ownership_percentage ?? row.ownership_pct ?? row.ownership_percent ?? row['Ownership %'],
    );
    return {
      address,
      label: (row.address_label ?? row.label ?? row.Label ?? null) as string | null,
      balance: this.num(row.token_amount ?? row.balance ?? row.Balance),
      balanceUsd: this.num(row.value_usd ?? row.balance_usd ?? row.Balance_USD),
      ownershipPct: ownership != null && ownership <= 1 ? ownership * 100 : ownership,
      change24h: this.num(row.balance_change_24h),
      change7d: this.num(row.balance_change_7d),
      change30d: this.num(row.balance_change_30d),
    };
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

  async getSmartMoneyHoldings(options?: {
    chains?: string[];
    minHolders?: number;
    minChange24hPct?: number;
    minValueUsd?: number;
    orderBy?: 'balance_24h_percent_change' | 'value_usd' | 'holders_count';
    limit?: number;
  }): Promise<{
    provider: 'nansen';
    raw: unknown;
    normalized: NansenSmartMoneyHolding[];
    error?: string;
  }> {
    if (!this.isConfigured()) {
      return {
        provider: 'nansen',
        raw: null,
        normalized: [],
        error: 'NANSEN_API_KEY is not configured',
      };
    }

    const chains = options?.chains?.length ? options.chains : ['ethereum', 'solana', 'base'];
    const limit = Math.min(Math.max(options?.limit ?? 25, 1), 50);
    const minHolders = options?.minHolders ?? 1;
    const minChange = options?.minChange24hPct ?? 0;
    const minValue = options?.minValueUsd ?? 0;
    const orderField = options?.orderBy ?? 'balance_24h_percent_change';

    const filters: Record<string, unknown> = {
      include_stablecoins: false,
      include_native_tokens: false,
    };
    if (minHolders > 0) filters.holders_count = { min: minHolders };
    if (minChange !== 0) filters.balance_24h_percent_change = { min: minChange };
    if (minValue > 0) filters.value_usd = { min: minValue };

    const result = await this.gateway.postRaw('/api/v1/smart-money/holdings', {
      chains,
      filters,
      pagination: { page: 1, per_page: limit },
      order_by: [{ field: orderField, direction: 'DESC' }],
    });

    if (!result.ok) {
      this.logger.warn(
        `Nansen smart-money holdings unavailable (${result.status}): ${result.error}`,
      );
      return {
        provider: 'nansen',
        raw: result.data,
        normalized: [],
        error: result.error || `Nansen holdings failed (${result.status})`,
      };
    }

    const parsed = result.data as { data?: NansenHoldingsApiRow[] };
    const rows = Array.isArray(parsed?.data) ? parsed.data : [];

    const normalized: NansenSmartMoneyHolding[] = rows
      .filter((row) => row.token_address && row.token_symbol)
      .map((row) => ({
        chain: row.chain || 'ethereum',
        tokenAddress: row.token_address as string,
        symbol: String(row.token_symbol),
        sectors: Array.isArray(row.token_sectors) ? row.token_sectors : [],
        valueUsd: typeof row.value_usd === 'number' ? row.value_usd : undefined,
        change24hPct:
          typeof row.balance_24h_percent_change === 'number'
            ? row.balance_24h_percent_change
            : undefined,
        holdersCount: typeof row.holders_count === 'number' ? row.holders_count : 0,
        shareOfHoldingsPct:
          typeof row.share_of_holdings_percent === 'number'
            ? row.share_of_holdings_percent
            : undefined,
        tokenAgeDays: typeof row.token_age_days === 'number' ? row.token_age_days : 0,
        marketCapUsd: typeof row.market_cap_usd === 'number' ? row.market_cap_usd : undefined,
      }));

    return { provider: 'nansen', raw: result.data, normalized };
  }
}
