/** Map SIC chain ids → GMGN OpenAPI chain codes. */
export function toGmgnChain(chain: string): string | null {
  const key = chain.trim().toLowerCase();
  if (!key) return null;
  if (key === 'sol' || key === 'solana') return 'sol';
  if (key === 'eth' || key === 'ether' || key === 'ethereum') return 'eth';
  if (key === 'bnb' || key === 'binance' || key === 'bsc') return 'bsc';
  if (key === 'base') return 'base';
  if (key === 'hood' || key === 'rh' || key === 'robin hood' || key === 'robinhood') {
    return 'robinhood';
  }
  if (key === 'arc' || key === 'stable' || key === 'monad') return key;
  return null;
}

/** Map GMGN chain codes → SIC chain ids used in the product. */
export function fromGmgnChain(chain: string): string {
  const key = chain.trim().toLowerCase();
  if (key === 'sol') return 'solana';
  if (key === 'eth') return 'ethereum';
  return key;
}

export const GMGN_DATA_CHAINS = [
  'sol',
  'bsc',
  'base',
  'eth',
  'robinhood',
  'arc',
  'stable',
] as const;
