import { apiFetch } from '@/lib/api';

export type OhlcvCandle = {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
};

export type TokenOhlcvResult = {
  ok: boolean;
  status: number;
  error: string | null;
  chain: string;
  address: string;
  dateRange: { from: string; to: string };
  data: unknown;
  candles: OhlcvCandle[];
  fetchedAt: string;
};

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toUnixSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === 'string' && value.trim()) {
    if (/^\d+$/.test(value.trim())) {
      const n = Number(value);
      return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
    }
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  return null;
}

function rowToCandle(row: Record<string, unknown>): OhlcvCandle | null {
  const time = toUnixSeconds(
    row.interval_start ??
      row.intervalStart ??
      row.timestamp ??
      row.time ??
      row.t ??
      row.date ??
      row.datetime ??
      row.block_timestamp,
  );
  const open = num(row.open ?? row.o ?? row.open_price ?? row.openUsd ?? row.open_usd);
  const high = num(row.high ?? row.h ?? row.high_price ?? row.highUsd ?? row.high_usd);
  const low = num(row.low ?? row.l ?? row.low_price ?? row.lowUsd ?? row.low_usd);
  const close = num(row.close ?? row.c ?? row.close_price ?? row.closeUsd ?? row.close_usd ?? row.price);
  if (time == null || open == null || high == null || low == null || close == null) {
    // Some Nansen candles only guarantee interval_start + market_cap; skip incomplete OHLC.
    return null;
  }
  const volume =
    num(row.volume_usd ?? row.volumeUsd ?? row.volume ?? row.v) ?? undefined;
  return { time, open, high, low, close, volume };
}

function findRows(data: unknown): Record<string, unknown>[] {
  if (!data) return [];
  if (Array.isArray(data)) {
    return data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }
  if (typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;

  // Single-token Nansen response: { data: OHLCVCandle[] }
  if (Array.isArray(obj.data)) {
    return obj.data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }

  // Batch response: { tokens: [{ token_address, data: [...] }] }
  if (Array.isArray(obj.tokens)) {
    const rows: Record<string, unknown>[] = [];
    for (const token of obj.tokens) {
      if (!token || typeof token !== 'object') continue;
      const nested = (token as { data?: unknown }).data;
      if (!Array.isArray(nested)) continue;
      for (const row of nested) {
        if (row && typeof row === 'object') rows.push(row as Record<string, unknown>);
      }
    }
    return rows;
  }

  for (const key of ['candles', 'ohlcv', 'items', 'result', 'points']) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
  }
  return [];
}

export function normalizeOhlcvCandles(data: unknown): OhlcvCandle[] {
  const rows = findRows(data);
  const candles = rows
    .map(rowToCandle)
    .filter((c): c is OhlcvCandle => c != null)
    .sort((a, b) => a.time - b.time);

  // Deduplicate identical timestamps (keep last)
  const byTime = new Map<number, OhlcvCandle>();
  for (const candle of candles) byTime.set(candle.time, candle);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function dateRangeForDays(days: number): { from: string; to: string } {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { from, to };
}

/** Candle sizes the chart can request. 1H and shorter are first. */
export const CHART_TIMEFRAMES = [
  { id: '1m', label: '1m', tv: '1', days: 1 },
  { id: '5m', label: '5m', tv: '5', days: 1 },
  { id: '15m', label: '15m', tv: '15', days: 2 },
  { id: '1h', label: '1H', tv: '60', days: 7 },
  { id: '4h', label: '4H', tv: '240', days: 30 },
  { id: '1d', label: '1D', tv: 'D', days: 90 },
] as const;

export type ChartTimeframeId = (typeof CHART_TIMEFRAMES)[number]['id'];

export function chartTimeframe(id: string) {
  return CHART_TIMEFRAMES.find((item) => item.id === id) ?? CHART_TIMEFRAMES[3];
}

/** Candle resolution that fits a multi-day chart window. */
export function timeframeForDays(days: number): string {
  if (days <= 1) return '15m';
  if (days <= 7) return '1h';
  if (days <= 30) return '4h';
  return '1d';
}

export async function fetchTokenOhlcv(
  chain: string,
  address: string,
  range?: { from?: string; to?: string; timeframe?: string },
): Promise<TokenOhlcvResult> {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  if (range?.timeframe) params.set('timeframe', range.timeframe);
  const qs = params.toString();
  const response = await apiFetch(
    `/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/ohlcv${qs ? `?${qs}` : ''}`,
  );
  const json = (await response.json().catch(() => null)) as
    | {
        success?: boolean;
        data?: {
          ok: boolean;
          status: number;
          error: string | null;
          chain: string;
          address: string;
          dateRange: { from: string; to: string };
          data: unknown;
          fetchedAt: string;
        };
        message?: string;
      }
    | null;

  if (!response.ok || !json?.data) {
    throw new Error(json?.message || `OHLCV failed (${response.status})`);
  }

  const payload = json.data;
  return {
    ...payload,
    candles: normalizeOhlcvCandles(payload.data),
  };
}
