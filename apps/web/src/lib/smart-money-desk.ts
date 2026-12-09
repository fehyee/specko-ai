import { apiFetch } from '@/lib/api';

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

export type SmartMoneyBoard = {
  ok: boolean;
  error: string | null;
  title: string;
  subtitle: string;
  signalCount: number;
  accumulatingCount: number;
  distributingCount: number;
  sectors: string[];
  items: SmartMoneyBoardRow[];
  fetchedAt: string;
};

export type SmartMoneyNetflowRow = {
  id: string;
  symbol: string;
  address: string;
  chainId: string;
  netflowUsd: number | null;
  inflowUsd: number | null;
  outflowUsd: number | null;
  traders: number | null;
};

export type SmartMoneyDexTrade = {
  id: string;
  symbol: string;
  address: string;
  chainId: string;
  side: string;
  valueUsd: number | null;
  trader: string | null;
  timestamp: string | null;
};

export type SmartMoneyPerpTrade = {
  id: string;
  symbol: string;
  side: string;
  valueUsd: number | null;
  trader: string | null;
  timestamp: string | null;
};

export type SmartMoneyPeek = {
  chain: string;
  address: string;
  holders: { ok: boolean; status: number; error: string | null; data: unknown };
  flows: { ok: boolean; status: number; error: string | null; data: unknown };
  fetchedAt: string;
};

export type SmartMoneyBoardParams = {
  chains?: string[];
  orderBy?: 'balance_24h_percent_change' | 'value_usd' | 'holders_count';
  minHolders?: number;
  minChange?: number;
  minValue?: number;
  limit?: number;
};

export type SmAlertRule = {
  id: string;
  name: string;
  minChange24hPct?: number;
  minValueUsd?: number;
  chains?: string[];
  createdAt: string;
};

const ALERTS_KEY = 'sic.smart-money.alerts.v1';

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null;
  if (!response.ok || !json?.data) {
    throw new Error(json?.message || `${fallback} (${response.status})`);
  }
  return json.data;
}

export async function fetchSmartMoneyBoard(
  params: SmartMoneyBoardParams = {},
): Promise<SmartMoneyBoard> {
  const qs = new URLSearchParams();
  if (params.chains?.length) qs.set('chains', params.chains.join(','));
  if (params.orderBy) qs.set('orderBy', params.orderBy);
  if (params.minHolders != null) qs.set('minHolders', String(params.minHolders));
  if (params.minChange != null) qs.set('minChange', String(params.minChange));
  if (params.minValue != null) qs.set('minValue', String(params.minValue));
  if (params.limit != null) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  const response = await apiFetch(`/smart-money/board${suffix}`);
  return parseData<SmartMoneyBoard>(response, 'Smart Money board failed');
}

export async function fetchSmartMoneyNetflows(chains?: string[], limit = 25) {
  const qs = new URLSearchParams();
  if (chains?.length) qs.set('chains', chains.join(','));
  qs.set('limit', String(limit));
  const response = await apiFetch(`/smart-money/netflows?${qs}`);
  return parseData<{
    ok: boolean;
    error: string | null;
    items: SmartMoneyNetflowRow[];
    fetchedAt: string;
  }>(response, 'Netflows failed');
}

export async function fetchSmartMoneyDexTrades(chains?: string[], limit = 25) {
  const qs = new URLSearchParams();
  if (chains?.length) qs.set('chains', chains.join(','));
  qs.set('limit', String(limit));
  const response = await apiFetch(`/smart-money/dex-trades?${qs}`);
  return parseData<{
    ok: boolean;
    error: string | null;
    items: SmartMoneyDexTrade[];
    fetchedAt: string;
  }>(response, 'DEX trades failed');
}

export async function fetchSmartMoneyPerpTrades(limit = 25) {
  const response = await apiFetch(`/smart-money/perp-trades?limit=${limit}`);
  return parseData<{
    ok: boolean;
    error: string | null;
    items: SmartMoneyPerpTrade[];
    fetchedAt: string;
  }>(response, 'Perp trades failed');
}

export async function fetchSmartMoneyPeek(chain: string, address: string) {
  const response = await apiFetch(
    `/smart-money/peek/${encodeURIComponent(chain)}/${encodeURIComponent(address)}`,
  );
  return parseData<SmartMoneyPeek>(response, 'Signal peek failed');
}

export function loadSmAlertRules(): SmAlertRule[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ALERTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as SmAlertRule[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSmAlertRules(rules: SmAlertRule[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ALERTS_KEY, JSON.stringify(rules));
}

export function rowMatchesAlert(row: SmartMoneyBoardRow, rule: SmAlertRule): boolean {
  if (rule.chains?.length && !rule.chains.includes(row.chainId)) return false;
  if (rule.minChange24hPct != null) {
    if (row.change24hPct == null || row.change24hPct < rule.minChange24hPct) return false;
  }
  if (rule.minValueUsd != null) {
    if (row.valueUsd == null || row.valueUsd < rule.minValueUsd) return false;
  }
  return true;
}

export function formatUsdCompact(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function formatPctSigned(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}
