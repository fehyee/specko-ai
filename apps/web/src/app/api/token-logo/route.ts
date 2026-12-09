import { NextResponse } from 'next/server';

import {
  dexScreenerTokenLogoUrl,
  isLikelyTokenAddress,
  normalizeTokenLogoChain,
} from '@/lib/token-logo';
import { collectLogoCandidates } from '@/lib/token-logo-resolve';

export const runtime = 'nodejs';

const POSITIVE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 30 * 60 * 1000;
const MAX_BYTES = 1_500_000;

type CacheEntry =
  | { kind: 'hit'; expiresAt: number; contentType: string; body: ArrayBuffer }
  | { kind: 'miss'; expiresAt: number };

const memoryCache = new Map<string, CacheEntry>();

const CACHE_HIT =
  'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';
const CACHE_MISS = 'public, max-age=1800, s-maxage=1800';

function isSafeUpstreamUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  if (/^(10\.|192\.168\.|169\.254\.)/.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;
  return true;
}

async function fetchImage(url: string): Promise<{ contentType: string; body: ArrayBuffer } | null> {
  if (!isSafeUpstreamUrl(url)) return null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'User-Agent': 'sic-ai-web/token-logo',
      },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0]!.trim();
    if (!contentType.startsWith('image/')) return null;
    const body = await res.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_BYTES) return null;
    return { contentType, body };
  } catch {
    return null;
  }
}

function pruneCache() {
  if (memoryCache.size < 500) return;
  const now = Date.now();
  for (const [key, entry] of memoryCache) {
    if (entry.expiresAt <= now) memoryCache.delete(key);
  }
  if (memoryCache.size < 800) return;
  const keys = [...memoryCache.keys()].slice(0, Math.floor(memoryCache.size / 2));
  for (const key of keys) memoryCache.delete(key);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const chain = normalizeTokenLogoChain(searchParams.get('chain'));
  const address = (searchParams.get('address') ?? '').trim();
  const srcRaw = (searchParams.get('src') ?? '').trim();

  if (!isLikelyTokenAddress(address)) {
    return new NextResponse(null, { status: 400 });
  }

  const cacheKey = `${chain}:${address.toLowerCase()}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.kind === 'miss') {
      return new NextResponse(null, {
        status: 404,
        headers: { 'Cache-Control': CACHE_MISS, 'X-SIC-Logo-Cache': 'HIT-MISS' },
      });
    }
    return new NextResponse(cached.body, {
      status: 200,
      headers: {
        'Content-Type': cached.contentType,
        'Cache-Control': CACHE_HIT,
        'X-SIC-Logo-Cache': 'HIT',
      },
    });
  }

  const candidates = await collectLogoCandidates({
    chain,
    address,
    src: srcRaw && isSafeUpstreamUrl(srcRaw) ? srcRaw : null,
    dexUrl: dexScreenerTokenLogoUrl(chain, address),
  });

  let resolved: { contentType: string; body: ArrayBuffer } | null = null;
  let source = '';
  for (const url of candidates) {
    resolved = await fetchImage(url);
    if (resolved) {
      source = new URL(url).hostname;
      break;
    }
  }

  pruneCache();

  if (!resolved) {
    memoryCache.set(cacheKey, { kind: 'miss', expiresAt: Date.now() + NEGATIVE_TTL_MS });
    return new NextResponse(null, {
      status: 404,
      headers: {
        'Cache-Control': CACHE_MISS,
        'X-SIC-Logo-Cache': 'MISS',
        'X-SIC-Logo-Tried': String(candidates.length),
      },
    });
  }

  memoryCache.set(cacheKey, {
    kind: 'hit',
    expiresAt: Date.now() + POSITIVE_TTL_MS,
    contentType: resolved.contentType,
    body: resolved.body,
  });

  return new NextResponse(resolved.body, {
    status: 200,
    headers: {
      'Content-Type': resolved.contentType,
      'Cache-Control': CACHE_HIT,
      'X-SIC-Logo-Cache': 'STORE',
      'X-SIC-Logo-Source': source,
    },
  });
}
