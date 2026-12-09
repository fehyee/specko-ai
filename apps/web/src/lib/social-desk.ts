import { apiFetch } from '@/lib/api';

export type SocialSort = 'change' | 'sentiment' | 'mentions' | 'attention';

export type SocialBoardChain =
  | 'all'
  | 'ethereum'
  | 'solana'
  | 'robinhood'
  | 'base'
  | 'bsc'
  | 'arbitrum'
  | 'polygon';

export const SOCIAL_BOARD_CHAINS: Array<{ id: SocialBoardChain; label: string }> = [
  { id: 'all', label: 'All chains' },
  { id: 'robinhood', label: 'Robinhood' },
  { id: 'ethereum', label: 'Ethereum' },
  { id: 'solana', label: 'Solana' },
  { id: 'base', label: 'Base' },
  { id: 'bsc', label: 'BNB Chain' },
  { id: 'arbitrum', label: 'Arbitrum' },
  { id: 'polygon', label: 'Polygon' },
];

export type SocialBoardRow = {
  rank: number;
  topic: string;
  symbol: string;
  name: string;
  attention?: number;
  sentiment?: number;
  mentions?: number;
  socialDominance?: number;
  engagements?: number;
  altRank?: number;
  price?: number;
  percentChange24h?: number;
  marketCap?: number;
  categories: string[];
  chainId?: string;
  address?: string;
  exchange?: string;
  attentionEstimated?: boolean;
  sentimentEstimated?: boolean;
  socialDominanceEstimated?: boolean;
  mentionsEstimated?: boolean;
};

export type SocialBoard = {
  ok: boolean;
  error: string | null;
  title: string;
  subtitle: string;
  sort: SocialSort;
  chain: SocialBoardChain;
  signalCount: number;
  hotCount: number;
  fearGreed?: { value: number; label: string };
  sectors: string[];
  items: SocialBoardRow[];
  fetchedAt: string;
};

export type SocialSeriesPoint = {
  time: number;
  sentiment?: number;
  price?: number;
  galaxyScore?: number;
  socialDominance?: number;
  interactions?: number;
  posts?: number;
};

export type SocialPost = {
  id: string;
  network: string;
  title: string;
  url: string;
  createdAt?: number;
  sentiment?: number;
  creator?: string;
  creatorDisplay?: string;
  interactions?: number;
};

export type CrowdVsSmartMoney = {
  label: string;
  code: 'confirmed' | 'hype' | 'stealth' | 'unwind' | 'mixed' | 'unknown';
  detail: string;
  crowdHeat: 'hot' | 'quiet' | 'neutral';
  smartMoneySide: 'accumulating' | 'distributing' | 'flat' | 'unknown';
  smartMoney?: {
    symbol: string;
    chainId: string;
    address: string;
    change24hPct?: number;
    valueUsd?: number;
    holdersCount?: number;
  };
};

export type SocialTokenDetail = {
  id: string;
  name: string;
  symbol: string;
  image?: string;
  marketCapUsd?: number;
  marketCapRank?: number | null;
  priceUsd?: number;
  percentChange24h?: number;
  volume24hUsd?: number;
  chainId?: string;
  address?: string;
};

export type SocialTopicDesk = {
  ok: boolean;
  error: string | null;
  topic: string;
  token: SocialTokenDetail | null;
  snapshot: {
    topic: string;
    name: string;
    symbol?: string;
    attention?: number;
    sentiment?: number;
    mentions?: number;
    socialDominance?: number;
    engagements?: number;
    contributors?: number;
    altRank?: number;
    price?: number;
    percentChange24h?: number;
    marketCap?: number;
    trend?: string;
    categories: string[];
    attentionEstimated?: boolean;
    sentimentEstimated?: boolean;
    socialDominanceEstimated?: boolean;
    mentionsEstimated?: boolean;
  } | null;
  posts: SocialPost[];
  crowdVsSmartMoney: CrowdVsSmartMoney;
  fetchedAt: string;
};

export type SocialHeat = {
  ok: boolean;
  error: string | null;
  items: SocialBoardRow[];
  fetchedAt: string;
};

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null;
  if (!response.ok || !json?.data) {
    throw new Error(json?.message || `${fallback} (${response.status})`);
  }
  return json.data;
}

export async function fetchSocialBoard(params: {
  sort?: SocialSort;
  sector?: string;
  limit?: number;
  chain?: SocialBoardChain;
} = {}): Promise<SocialBoard> {
  const qs = new URLSearchParams();
  if (params.sort) qs.set('sort', params.sort);
  if (params.sector) qs.set('sector', params.sector);
  if (params.limit != null) qs.set('limit', String(params.limit));
  if (params.chain) qs.set('chain', params.chain);
  const suffix = qs.toString() ? `?${qs}` : '';
  const response = await apiFetch(`/social/board${suffix}`);
  return parseData<SocialBoard>(response, 'Social board failed');
}

export async function fetchSocialTopic(topic: string): Promise<SocialTopicDesk> {
  const response = await apiFetch(`/social/topic/${encodeURIComponent(topic)}`);
  return parseData<SocialTopicDesk>(response, 'Social topic failed');
}

export async function fetchSocialHeat(topics: string[]): Promise<SocialHeat> {
  const response = await apiFetch('/social/heat', {
    method: 'POST',
    body: JSON.stringify({ topics }),
  });
  return parseData<SocialHeat>(response, 'Social heat failed');
}

export function formatUsdCompact(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(value >= 1 ? 2 : 4)}`;
}

export function formatPctSigned(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

/** Compact signed % for tight heatmap tiles — caps absurd DEX outliers. */
export function formatPctHeat(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '-';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}999K%+`;
  if (abs >= 10_000) return `${sign}${Math.round(abs / 1000)}K%`;
  if (abs >= 1000) return `${sign}${Math.round(abs)}%`;
  if (abs >= 100) return `${sign}${abs.toFixed(0)}%`;
  return `${sign}${abs.toFixed(1)}%`;
}

export function formatCompact(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toFixed(value >= 100 ? 0 : 1);
}

export function formatMetric(value?: number | null, suffix = '') {
  if (value == null || !Number.isFinite(value)) return '—';
  const decimals = suffix === '%' && Math.abs(value) < 10 ? 1 : 0;
  return `${value.toFixed(decimals)}${suffix}`;
}

export function askSocialQuery(name: string) {
  return `What’s the News Pulse around ${name}? Stay on this exact token (ticker, name, and contract).`;
}
