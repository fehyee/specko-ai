/** Token logo resolution + same-origin proxy URLs. */

const DEX_CHAIN: Record<string, string> = {
  sol: 'solana',
  solana: 'solana',
  eth: 'ethereum',
  ethereum: 'ethereum',
  base: 'base',
  bsc: 'bsc',
  binance: 'bsc',
  robinhood: 'robinhood',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  polygon: 'polygon',
  avalanche: 'avalanche',
};

export function normalizeTokenLogoChain(chain?: string | null): string {
  const key = (chain ?? 'solana').trim().toLowerCase();
  return DEX_CHAIN[key] ?? key;
}

export function isLikelyTokenAddress(address?: string | null): boolean {
  const a = (address ?? '').trim();
  if (!a || a.toLowerCase() === 'native') return false;
  if (a.startsWith('0x') && /^0x[a-fA-F0-9]{40}$/.test(a)) return true;
  // Solana-style base58
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
}

/** Stable DexScreener CDN URL for a token (browser/CDN friendly). */
export function dexScreenerTokenLogoUrl(
  chain?: string | null,
  address?: string | null,
): string | null {
  const a = (address ?? '').trim();
  if (!isLikelyTokenAddress(a)) return null;
  const dexChain = normalizeTokenLogoChain(chain);
  return `https://dd.dexscreener.com/ds-data/tokens/${dexChain}/${a}.png`;
}

/**
 * Same-origin proxy URL — browser caches this hard; server fetches upstream once.
 * Prefer this in UI instead of hotlinking third-party logo hosts.
 */
export function tokenLogoProxyUrl(opts: {
  chain?: string | null;
  address?: string | null;
  /** Optional upstream logo (e.g. from market rank). Tried first by the proxy. */
  src?: string | null;
}): string | null {
  const address = (opts.address ?? '').trim();
  if (!isLikelyTokenAddress(address)) return null;
  const chain = normalizeTokenLogoChain(opts.chain);
  const params = new URLSearchParams({
    chain,
    address,
  });
  const src = (opts.src ?? '').trim();
  if (src.startsWith('https://') || src.startsWith('http://')) {
    params.set('src', src);
  }
  return `/api/token-logo?${params.toString()}`;
}
