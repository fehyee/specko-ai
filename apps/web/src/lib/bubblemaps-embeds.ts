/** Bubblemaps iframe embed helpers — https://docs.bubblemaps.io/iframe/quickstart */

/** SIC / app chain ids → Bubblemaps `chain` query param. */
const BUBBLEMAPS_CHAIN: Record<string, string> = {
  ethereum: 'eth',
  eth: 'eth',
  solana: 'solana',
  base: 'base',
  bsc: 'bsc',
  binance: 'bsc',
  bnb: 'bsc',
  tron: 'tron',
  sonic: 'sonic',
  ton: 'ton',
  avalanche: 'avalanche',
  avax: 'avalanche',
  polygon: 'polygon',
  matic: 'polygon',
  monad: 'monad',
  aptos: 'aptos',
  arbitrum: 'arbitrum',
  hyperevm: 'hyperevm',
  robinhood: 'robinhood',
};

const SUPPORTED = new Set(Object.values(BUBBLEMAPS_CHAIN));

export function bubblemapsPartnerId() {
  const raw = process.env.NEXT_PUBLIC_BUBBLEMAPS_PARTNER_ID?.trim();
  return raw || 'demo';
}

/** `demo` only embeds on localhost / 0.0.0.0 — production needs a real partner id. */
export function isBubblemapsDemoPartner() {
  return bubblemapsPartnerId().toLowerCase() === 'demo';
}

export function isLocalBubblemapsHost(hostname?: string) {
  const host = (
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  ).toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost')
  );
}

/** True when the iframe would be blocked by Bubblemaps domain allowlisting. */
export function isBubblemapsEmbedBlocked(hostname?: string) {
  return isBubblemapsDemoPartner() && !isLocalBubblemapsHost(hostname);
}

export function bubblemapsChainId(chain: string): string | null {
  const key = chain.trim().toLowerCase();
  if (!key) return null;
  const mapped = BUBBLEMAPS_CHAIN[key];
  if (mapped) return mapped;
  // Pass-through only if Bubblemaps already uses this slug
  if (SUPPORTED.has(key)) return key;
  return null;
}

export function isBubblemapsSupported(chain: string) {
  return bubblemapsChainId(chain) != null;
}

export function bubblemapsEmbedUrl(input: { chain: string; address: string }) {
  const chain = bubblemapsChainId(input.chain);
  if (!chain) {
    throw new Error(`Bubblemaps does not support chain: ${input.chain}`);
  }
  const address = input.address.trim();
  if (!address) throw new Error('Token address required');

  const qs = new URLSearchParams({
    chain,
    address,
    partnerId: bubblemapsPartnerId(),
  });
  return `https://iframe.bubblemaps.io/map?${qs.toString()}`;
}

/** Public Bubblemaps page (works without partner whitelist). */
export function bubblemapsPublicUrl(input: { chain: string; address: string }) {
  const chain = bubblemapsChainId(input.chain);
  if (!chain) return null;
  const address = input.address.trim();
  if (!address) return null;
  return `https://app.bubblemaps.io/${chain}/token/${address}`;
}
