import { apiFetch } from '@/lib/api';
import { SITE_URL } from '@/lib/site';

export const CONVICTION_SIZE_MODES = ['hidden', 'bucket', 'exact'] as const;
export type ConvictionSizeMode = (typeof CONVICTION_SIZE_MODES)[number];

export type ConvictionDisclosure = {
  sizeMode: ConvictionSizeMode;
  liveStatus: boolean;
  showPnl: boolean;
  note: string | null;
};

export type ConvictionSizeView =
  | { mode: 'hidden' }
  | { mode: 'bucket'; label: string }
  | { mode: 'exact'; usd: number };

export type ConvictionHoldingView = 'holding' | 'exited' | 'frozen' | null;

export type PublicConviction = {
  slug: string;
  handle: string;
  token: {
    symbol: string;
    name: string | null;
    mint: string;
    chain: string;
  };
  boughtAt: string;
  calledAt: string;
  size: ConvictionSizeView;
  holding: ConvictionHoldingView;
  pnlPct: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  note: string | null;
  verified: true;
  fingerprint: string;
  status: 'ACTIVE' | 'EXITED';
};

export type OwnerConviction = PublicConviction & {
  id: string;
  publicUrl: string;
  disclosure: ConvictionDisclosure;
  revoked: boolean;
};

export type ConvictionLeaderboardCaller = {
  rank: number;
  handle: string;
  calls: number;
  bestPnlPct: number | null;
  avgPnlPct: number | null;
  bestSymbol: string | null;
};

export type ConvictionLeaderboard = {
  callers: ConvictionLeaderboardCaller[];
  calls: Array<PublicConviction & { rank: number }>;
};

export type CallableFill = {
  id: string;
  chain: string;
  tokenMint: string;
  tokenSymbol: string;
  costUsd: number | null;
  filledAt: string;
  alreadyCalled: boolean;
  convictionSlug: string | null;
};

export type CreateConvictionInput = {
  chain: string;
  tokenMint?: string;
  tokenSymbol?: string;
  tokenName?: string;
  executionOrderId?: string;
  disclosure?: Partial<ConvictionDisclosure>;
};

function publicApiBase(): string {
  const browser = process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined') {
    if (browser === undefined) return 'http://localhost:4000';
    return browser.trim().replace(/\/$/, '');
  }
  const server =
    process.env.API_PROXY_TARGET?.trim() ||
    (browser !== undefined ? browser.trim() : '') ||
    'http://localhost:4000';
  return server.replace(/\/$/, '') || 'http://localhost:4000';
}

async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string | string[]; error?: string }
    | null;
  if (!response.ok || !json?.success || json.data === undefined) {
    const raw = json?.message;
    const fromMessage = Array.isArray(raw)
      ? raw.map(String).filter(Boolean).join(' ')
      : typeof raw === 'string'
        ? raw
        : '';
    const message =
      fromMessage.trim() ||
      (typeof json?.error === 'string' ? json.error.trim() : '') ||
      fallback;
    throw new Error(message);
  }
  return json.data;
}

export async function fetchPublicConviction(slug: string): Promise<PublicConviction> {
  const url = `${publicApiBase()}/api/v1/convictions/public/${encodeURIComponent(slug)}`;
  const response = await fetch(url, {
    cache: 'no-store',
    headers: { 'ngrok-skip-browser-warning': '1' },
  });
  return parseData<PublicConviction>(response, 'Conviction not found');
}

export async function fetchConvictionLeaderboard(): Promise<ConvictionLeaderboard> {
  const response = await apiFetch('/convictions/leaderboard');
  return parseData<ConvictionLeaderboard>(response, 'Failed to load leaderboard');
}

export async function fetchMyConvictions(): Promise<OwnerConviction[]> {
  const response = await apiFetch('/convictions');
  return parseData<OwnerConviction[]>(response, 'Failed to load convictions');
}

export async function fetchCallableFills(): Promise<CallableFill[]> {
  const response = await apiFetch('/convictions/fills');
  return parseData<CallableFill[]>(response, 'Failed to load fills');
}

export async function createConviction(input: CreateConvictionInput): Promise<OwnerConviction> {
  const response = await apiFetch('/convictions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<OwnerConviction>(response, 'Could not publish conviction');
}

export async function patchConviction(
  id: string,
  body: { disclosure?: Partial<ConvictionDisclosure>; status?: 'REVOKED' },
): Promise<OwnerConviction> {
  const response = await apiFetch(`/convictions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return parseData<OwnerConviction>(response, 'Could not update conviction');
}

export function convictionPublicUrl(slug: string, origin = SITE_URL): string {
  return `${origin.replace(/\/$/, '')}/c/${slug}`;
}

export function convictionOgImageUrl(slug: string, origin = SITE_URL): string {
  return `${convictionPublicUrl(slug, origin)}/opengraph-image`;
}

export function convictionShareText(
  card: Pick<PublicConviction, 'token' | 'handle' | 'priceUsd' | 'marketCapUsd'>,
): string {
  const bits = [
    `Called $${card.token.symbol} on Specko`,
    `Verified buy by @${card.handle}`,
  ];
  if (card.priceUsd != null && Number.isFinite(card.priceUsd)) {
    bits.push(`Price ${formatShareUsd(card.priceUsd)}`);
  }
  if (card.marketCapUsd != null && Number.isFinite(card.marketCapUsd)) {
    bits.push(`MC ${formatShareUsdCompact(card.marketCapUsd)}`);
  }
  bits.push('wallet private');
  return `${bits.join(' · ')}.`;
}

function formatShareUsd(n: number): string {
  if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 4 })}`;
  return `$${n.toPrecision(4)}`;
}

function formatShareUsdCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return formatShareUsd(n);
}

export function twitterShareUrl(url: string, text: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

export function telegramShareUrl(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

export async function fetchConvictionOgFile(slug: string): Promise<File> {
  const response = await fetch(`/c/${encodeURIComponent(slug)}/opengraph-image`, {
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Could not load card image');
  const blob = await response.blob();
  const png = blob.type.includes('png') ? blob : new Blob([await blob.arrayBuffer()], { type: 'image/png' });
  return new File([png], `sic-conviction-${slug.slice(0, 10)}.png`, { type: 'image/png' });
}

export function downloadConvictionOgFile(file: File) {
  const href = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = href;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1500);
}

export async function copyConvictionOgFile(file: File): Promise<boolean> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_CONVICTION_DISCLOSURE: ConvictionDisclosure = {
  sizeMode: 'bucket',
  liveStatus: true,
  showPnl: false,
  note: null,
};
