import { apiFetch } from '@/lib/api';

export type ScreenerRow = {
  chain: string;
  address: string;
  symbol: string;
  name?: string | null;
  logoUrl?: string | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  priceUsd: number | null;
  /** Percent units (12.5 = +12.5%). */
  priceChangePct: number | null;
  priceChangePct5m?: number | null;
  priceChangePct1h?: number | null;
  priceChangePct6h?: number | null;
  priceChangePct24h?: number | null;
  volumeUsd: number | null;
  buyVolumeUsd: number | null;
  sellVolumeUsd: number | null;
  netflowUsd: number | null;
  traders: number | null;
  buyers: number | null;
  sellers: number | null;
  swaps?: number | null;
  buys?: number | null;
  sells?: number | null;
  holders?: number | null;
  smartMoneyCount?: number | null;
  kolCount?: number | null;
  whaleCount?: number | null;
  specialEntityCount?: number | null;
  fdvUsd: number | null;
  tokenAgeDays: number | null;
  exchange?: string | null;
  launchpad?: string | null;
  isHoneypot?: boolean | null;
  isWashTrading?: boolean | null;
  rugRatio?: number | null;
  renounced?: boolean | null;
  top10HolderRate?: number | null;
  creatorAddress?: string | null;
  creatorClose?: boolean | null;
  launchpadStatus?: string | null;
  devRecord?: 'clean' | 'mixed' | 'serial' | 'fresh' | null;
  devCreatedCount?: number | null;
  devGraduatedCount?: number | null;
  devGraduationRate?: number | null;
  devDumpRate?: number | null;
  devSegmentRug?: number | null;
  devSegmentGraduated?: number | null;
  devSegmentDead?: number | null;
  source?: 'rank' | 'screener';
};

export type TokenScreenerParams = {
  chains?: string[];
  timeframe?: string;
  traderType?: string;
  includeStablecoins?: boolean;
  orderBy?: string;
  orderDirection?: string;
  minMarketCap?: number;
  maxMarketCap?: number;
  minVolume?: number;
  minLiquidity?: number;
  minPriceChange?: number;
  maxTokenAgeDays?: number;
  limit?: number;
  page?: number;
};

export type TokenScreenerResult = {
  ok: boolean;
  error?: string;
  items: ScreenerRow[];
  pagination: { page?: number; per_page?: number; is_last_page?: boolean } | null;
  fetchedAt: string;
  note?: string;
};

export type NansenSection = {
  ok: boolean;
  status: number;
  error: string | null;
  data: unknown;
};

export type DateRangeValue = { from: string; to: string };

export type TokenProfile = {
  chain: string;
  address: string;
  symbol: string | null;
  dateRange?: DateRangeValue;
  info: NansenSection;
  flows: NansenSection;
  holders: NansenSection;
  traders?: NansenSection;
  whoBought: NansenSection;
  security: unknown;
  marketMeta?: { ok: boolean; data: unknown } | null;
  marketSecurity?: { ok: boolean; data: unknown } | null;
  coingecko?: {
    ok: boolean;
    info: {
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
    } | null;
    price: {
      address: string;
      usd?: number;
      change24hPct?: number;
      attribution: 'CoinGecko';
    } | null;
    attribution: 'CoinGecko';
  } | null;
  fetchedAt: string;
};

export type WalletProfile = {
  chain: string;
  address: string;
  dateRange?: DateRangeValue;
  balances: NansenSection;
  pnlSummary: NansenSection;
  counterparties: NansenSection;
  related: NansenSection;
  dexTrades: NansenSection;
  security: unknown;
  fetchedAt: string;
};

export type SectionResult = NansenSection & {
  chain: string;
  address: string;
  dateRange: DateRangeValue;
  fetchedAt: string;
  section?: string;
};

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null;
  if (!response.ok) {
    throw new Error(
      (typeof json?.message === 'string' && json.message) ||
        `${fallback} (${response.status})`,
    );
  }
  if (!json?.data) throw new Error(fallback);
  return json.data;
}

export async function fetchTokenScreener(
  params: TokenScreenerParams,
): Promise<TokenScreenerResult> {
  const response = await apiFetch('/tokens/screener', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return parseData<TokenScreenerResult>(response, 'Token screener failed');
}

export async function fetchTokenProfile(
  chain: string,
  address: string,
  range?: DateRangeValue,
): Promise<TokenProfile> {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const qs = params.toString();
  const response = await apiFetch(
    `/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(address)}${qs ? `?${qs}` : ''}`,
  );
  return parseData<TokenProfile>(response, 'Token profile failed');
}

export async function fetchTokenWhoBoughtSold(
  chain: string,
  address: string,
  range: DateRangeValue,
  side: 'BUY' | 'SELL' = 'BUY',
): Promise<SectionResult> {
  const params = new URLSearchParams({
    from: range.from,
    to: range.to,
    side,
  });
  const response = await apiFetch(
    `/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/who-bought-sold?${params}`,
  );
  return parseData<SectionResult>(response, 'Who bought/sold failed');
}

export async function fetchWalletProfile(
  chain: string,
  address: string,
  range?: DateRangeValue,
): Promise<WalletProfile> {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const qs = params.toString();
  const response = await apiFetch(
    `/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}${qs ? `?${qs}` : ''}`,
  );
  return parseData<WalletProfile>(response, 'Wallet profile failed');
}

export async function fetchWalletSection(
  chain: string,
  address: string,
  section: 'pnl-summary' | 'counterparties' | 'dex-trades',
  range: DateRangeValue,
): Promise<SectionResult> {
  const params = new URLSearchParams({ from: range.from, to: range.to });
  const response = await apiFetch(
    `/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(address)}/sections/${section}?${params}`,
  );
  return parseData<SectionResult>(response, `Wallet ${section} failed`);
}

export function formatUsd(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  if (abs >= 1) return `$${value.toFixed(digits)}`;
  if (abs >= 0.0001) return `$${value.toFixed(6)}`;
  return `$${value.toExponential(2)}`;
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export type RecentEntity = {
  kind: 'token' | 'wallet';
  chain: string;
  address: string;
  label: string;
  at: number;
};

const RECENT_KEY = 'sic.recent.entities';

export function listRecentEntities(kind?: 'token' | 'wallet'): RecentEntity[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as RecentEntity[]) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    return kind ? list.filter((item) => item.kind === kind) : list;
  } catch {
    return [];
  }
}

export function pushRecentEntity(item: Omit<RecentEntity, 'at'>) {
  if (typeof window === 'undefined') return;
  const next: RecentEntity = { ...item, at: Date.now() };
  const prev = listRecentEntities().filter(
    (row) => !(row.kind === item.kind && row.chain === item.chain && row.address === item.address),
  );
  localStorage.setItem(RECENT_KEY, JSON.stringify([next, ...prev].slice(0, 20)));
}

export function shortAddress(address: string, size = 4): string {
  if (!address || address.length < size * 2 + 2) return address;
  return `${address.slice(0, size + 2)}…${address.slice(-size)}`;
}
