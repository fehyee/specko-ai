import { Injectable, Logger } from '@nestjs/common';

export type BreadcrumbsAttribution = {
  entityLabel?: string;
  entityTags: string[];
  ensOrDomain?: string;
  balanceRaw?: string;
  decimals?: number;
  firstTransaction?: string;
  lastTransaction?: string;
  incomingTxCount?: number;
  outgoingTxCount?: number;
  totalTxCount?: number;
};

export type BreadcrumbsCallResult<T = unknown> = {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
};

const CHAIN_MAP: Record<string, string> = {
  ethereum: 'ETH',
  base: 'BASE',
  arbitrum: 'ARB',
  bsc: 'BNB',
  optimism: 'OP',
  polygon: 'MATIC',
  solana: 'SOL',
  bitcoin: 'BTC',
};

const BASE = 'https://v2.breadcrumbs.one';

function cleanLabel(value?: string) {
  if (!value) return undefined;
  const cleaned = value.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  return cleaned || undefined;
}

function coerceBreadcrumbsDate(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
  }
  if (typeof value === 'string' && value.trim()) {
    const t = value.trim();
    if (/^\d{10,13}$/.test(t)) {
      const n = Number(t);
      const ms = t.length <= 10 ? n * 1000 : n;
      const d = new Date(ms);
      return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
    }
    const parsed = Date.parse(t);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
    return t;
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

@Injectable()
export class BreadcrumbsService {
  private readonly logger = new Logger(BreadcrumbsService.name);
  private readonly cache = new Map<
    string,
    { at: number; value: BreadcrumbsAttribution | null; raw: unknown }
  >();
  private readonly ttlMs = 20 * 60_000;
  private readonly exhaustedUntil = new Map<string, number>();
  private roundRobin = 0;

  private allKeys() {
    const bundled = (process.env.BREADCRUMBS_API_KEYS ?? '')
      .split(/[,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    const primary = process.env.BREADCRUMBS_API_KEY?.trim();
    return [...new Set(primary ? [primary, ...bundled] : bundled)];
  }

  isConfigured() {
    return this.allKeys().length > 0;
  }

  private liveKeys() {
    const now = Date.now();
    return this.allKeys().filter((key) => now >= (this.exhaustedUntil.get(key) ?? 0));
  }

  mapChain(chainId?: string): string | null {
    if (!chainId) return null;
    return CHAIN_MAP[chainId.toLowerCase()] ?? null;
  }

  async getAttribution(
    address: string,
    chainId: string,
  ): Promise<{
    provider: 'breadcrumbs';
    raw: unknown;
    normalized: BreadcrumbsAttribution | null;
  }> {
    const chain = this.mapChain(chainId);
    if (!this.isConfigured() || !chain) {
      return { provider: 'breadcrumbs', raw: null, normalized: null };
    }

    const cacheKey = `${chain}:${address.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.at < this.ttlMs) {
      return { provider: 'breadcrumbs', raw: cached.raw, normalized: cached.value };
    }

    const result = await this.request('POST', `${BASE}/attribution/address`, { chain, address });
    if (!result.ok || !result.data) {
      return { provider: 'breadcrumbs', raw: result.data, normalized: null };
    }

    try {
      const raw = result.data as {
        breadcrumbs?: Array<{
          entity_label?: string;
          entity_tags?: string[];
          data_source?: string;
        }>;
        info?: {
          balance?: string;
          decimals?: number;
          first_transaction?: string | number;
          last_transaction?: string | number;
          incoming_tx_count?: number;
          outgoing_tx_count?: number;
          total_tx_count?: number;
        };
        error?: string;
        status?: number;
      };

      const rows = raw.breadcrumbs ?? [];
      const named = rows.find((row) => row.entity_label?.trim());
      const domainish = rows.find((row) =>
        /\.(eth|unstoppable|crypto|sol)\b/i.test(row.entity_label ?? ''),
      );
      const tags = [...new Set(rows.flatMap((row) => row.entity_tags ?? []).filter(Boolean))];

      const normalized: BreadcrumbsAttribution = {
        entityLabel: cleanLabel(named?.entity_label),
        entityTags: tags,
        ensOrDomain: cleanLabel(domainish?.entity_label),
        balanceRaw: raw.info?.balance,
        decimals: raw.info?.decimals,
        firstTransaction: coerceBreadcrumbsDate(raw.info?.first_transaction),
        lastTransaction: coerceBreadcrumbsDate(raw.info?.last_transaction),
        incomingTxCount: raw.info?.incoming_tx_count,
        outgoingTxCount: raw.info?.outgoing_tx_count,
        totalTxCount: raw.info?.total_tx_count,
      };

      this.cache.set(cacheKey, { at: Date.now(), value: normalized, raw });
      return { provider: 'breadcrumbs', raw, normalized };
    } catch (error) {
      this.logger.warn(
        `Breadcrumbs attribution error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'breadcrumbs', raw: null, normalized: null };
    }
  }

  /** Address risk score (plan-dependent). */
  async getRiskAddress(address: string, chainId: string): Promise<BreadcrumbsCallResult> {
    const chain = this.mapChain(chainId);
    if (!this.isConfigured() || !chain) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: !this.isConfigured() ? 'BREADCRUMBS_API_KEY is not configured' : 'Unsupported chain',
      };
    }

    const url = `${BASE}/risk/address?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}`;
    return this.request('GET', url);
  }

  /** Relationship / path finder between addresses. */
  async findRelationships(
    addresses: string[],
    chainId: string,
  ): Promise<BreadcrumbsCallResult> {
    const chain = this.mapChain(chainId);
    if (!this.isConfigured() || !chain) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: !this.isConfigured() ? 'BREADCRUMBS_API_KEY is not configured' : 'Unsupported chain',
      };
    }
    if (addresses.length < 2) {
      return { ok: false, status: 400, data: null, error: 'Need at least two addresses' };
    }

    return this.request('POST', `${BASE}/relationship/finder`, {
      chain,
      addresses,
    });
  }

  /** Incoming / outgoing exposure expand. */
  async smartExpandRelationship(
    address: string,
    chainId: string,
    direction: 'Incoming' | 'Outgoing' = 'Outgoing',
  ): Promise<BreadcrumbsCallResult> {
    const chain = this.mapChain(chainId);
    if (!this.isConfigured() || !chain) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: !this.isConfigured() ? 'BREADCRUMBS_API_KEY is not configured' : 'Unsupported chain',
      };
    }

    return this.request('POST', `${BASE}/smartexpand/relationship`, {
      chain,
      address,
      direction,
    });
  }

  /** Pull counterparty-looking addresses from a Breadcrumbs payload. */
  extractExpandEdges(
    data: unknown,
    seedAddress: string,
    chainId: string,
    direction: 'Incoming' | 'Outgoing',
  ): Array<{
    address: string;
    label?: string;
    valueUsd?: number | null;
  }> {
    const rows = this.extractRows(data);
    const out: Array<{ address: string; label?: string; valueUsd?: number | null }> = [];
    const seed = seedAddress.toLowerCase();

    for (const row of rows) {
      const candidates = [
        row.counter_address,
        row.counterparty,
        row.counterparty_address,
        row.address,
        row.to_address,
        row.from_address,
        row.receiver_address,
        row.sender_address,
      ];
      let address: string | null = null;
      for (const c of candidates) {
        if (typeof c === 'string' && c.trim() && c.toLowerCase() !== seed) {
          address = c.trim();
          break;
        }
      }
      if (!address) continue;
      const label =
        (typeof row.label === 'string' && row.label) ||
        (typeof row.entity_label === 'string' && row.entity_label) ||
        (typeof row.counter_address_label === 'string' && row.counter_address_label) ||
        undefined;
      const valueUsd = this.num(
        row.value_usd ?? row.amount_usd ?? row.usd_value ?? row.volume_usd ?? row.total_usd,
      );
      out.push({ address, label: cleanLabel(label), valueUsd });
    }

    // Some payloads nest under clusters / hops
    if (!out.length) {
      const root = asRecord(data);
      const nested = root?.clusters ?? root?.hops ?? root?.paths ?? root?.relationships;
      for (const row of this.extractRows(nested)) {
        const address =
          (typeof row.address === 'string' && row.address) ||
          (typeof row.counter_address === 'string' && row.counter_address) ||
          null;
        if (!address || address.toLowerCase() === seed) continue;
        out.push({
          address,
          label: cleanLabel(
            typeof row.label === 'string'
              ? row.label
              : typeof row.entity_label === 'string'
                ? row.entity_label
                : undefined,
          ),
          valueUsd: this.num(row.value_usd ?? row.amount_usd),
        });
      }
    }

    void direction;
    void chainId;
    return out;
  }

  extractPathEdges(
    data: unknown,
    chainId: string,
  ): Array<{ from: string; to: string; label?: string; valueUsd?: number | null }> {
    const edges: Array<{ from: string; to: string; label?: string; valueUsd?: number | null }> = [];
    for (const row of this.extractRows(data)) {
      const from =
        (typeof row.from === 'string' && row.from) ||
        (typeof row.from_address === 'string' && row.from_address) ||
        (typeof row.sender_address === 'string' && row.sender_address) ||
        (typeof row.source === 'string' && row.source) ||
        null;
      const to =
        (typeof row.to === 'string' && row.to) ||
        (typeof row.to_address === 'string' && row.to_address) ||
        (typeof row.receiver_address === 'string' && row.receiver_address) ||
        (typeof row.target === 'string' && row.target) ||
        null;
      if (!from || !to) continue;
      edges.push({
        from,
        to,
        label:
          cleanLabel(
            typeof row.label === 'string'
              ? row.label
              : typeof row.relation === 'string'
                ? row.relation
                : typeof row.type === 'string'
                  ? row.type
                  : undefined,
          ) || 'path',
        valueUsd: this.num(row.value_usd ?? row.amount_usd),
      });
    }
    void chainId;
    return edges;
  }

  private headers(apiKey: string): Record<string, string> {
    return {
      'X-API-KEY': apiKey,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  private markKeyExhausted(apiKey: string) {
    const now = new Date();
    const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
    this.exhaustedUntil.set(apiKey, nextMonth);
    const idx = this.allKeys().indexOf(apiKey) + 1;
    this.logger.warn(
      `Breadcrumbs key ${idx}/${this.allKeys().length} exhausted until ${new Date(nextMonth).toISOString()} — rotating`,
    );
  }

  private isCreditExhausted(result: BreadcrumbsCallResult) {
    if (result.status === 402) return true;
    const blob = `${result.error ?? ''} ${JSON.stringify(result.data ?? '')}`.toLowerCase();
    return /credits? (exhausted|exceeded)|insufficient credits|quota (exceeded|exhausted)|payment required/.test(
      blob,
    );
  }

  private shouldRotate(result: BreadcrumbsCallResult) {
    if (this.isCreditExhausted(result)) return 'credits';
    if (result.status === 401) return 'auth';
    if (result.status === 429) return 'rate';
    return null;
  }

  private async request(
    method: 'GET' | 'POST',
    url: string,
    body?: Record<string, unknown>,
  ): Promise<BreadcrumbsCallResult> {
    const live = this.liveKeys();
    if (!live.length) {
      return {
        ok: false,
        status: 402,
        data: null,
        error: this.allKeys().length
          ? 'Flow intel unavailable'
          : 'BREADCRUMBS_API_KEY is not configured',
      };
    }

    const start = this.roundRobin % live.length;
    this.roundRobin += 1;
    const ordered = [...live.slice(start), ...live.slice(0, start)];

    let last: BreadcrumbsCallResult = {
      ok: false,
      status: 402,
      data: null,
      error: 'Flow intel unavailable',
    };

    for (const apiKey of ordered) {
      last = await this.requestWithKey(method, url, apiKey, body);
      const rotate = this.shouldRotate(last);
      if (rotate === 'credits' || rotate === 'auth') {
        this.markKeyExhausted(apiKey);
        continue;
      }
      if (rotate === 'rate') continue;
      return last;
    }

    return last;
  }

  private async requestWithKey(
    method: 'GET' | 'POST',
    url: string,
    apiKey: string,
    body?: Record<string, unknown>,
  ): Promise<BreadcrumbsCallResult> {
    try {
      const response = await fetch(url, {
        method,
        headers: this.headers(apiKey),
        body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { raw: text.slice(0, 2000) };
      }

      if (!response.ok) {
        const errObj = asRecord(parsed);
        const error =
          (typeof errObj?.error === 'string' && errObj.error) ||
          (typeof errObj?.detail === 'string' && errObj.detail) ||
          `Upstream failed (${response.status})`;
        const creditish = /credits|quota|exhausted|billing|payment required/i.test(error);
        this.logger.warn(
          creditish
            ? `Breadcrumbs ${method} → ${response.status} (credits/quota) — will rotate key`
            : `Breadcrumbs ${method} ${url} → ${response.status}: ${error}`,
        );
        return { ok: false, status: response.status, data: parsed, error };
      }

      return { ok: true, status: response.status, data: parsed, error: null };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Breadcrumbs request error: ${msg}`);
      return { ok: false, status: 0, data: null, error: msg };
    }
  }

  private extractRows(data: unknown): Record<string, unknown>[] {
    if (!data) return [];
    if (Array.isArray(data)) {
      return data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
    const obj = asRecord(data);
    if (!obj) return [];
    for (const key of [
      'data',
      'items',
      'results',
      'relationships',
      'paths',
      'hops',
      'clusters',
      'exposures',
      'nodes',
      'edges',
    ]) {
      const nested = obj[key];
      if (Array.isArray(nested)) {
        return nested.filter(
          (row): row is Record<string, unknown> => !!row && typeof row === 'object',
        );
      }
    }
    return [];
  }

  private num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const n = Number(value.replace(/[$,%\s,]/g, ''));
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }
}
