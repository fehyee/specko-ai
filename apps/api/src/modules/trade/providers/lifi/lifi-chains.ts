/**
 * SIC chain id → LI.FI numeric chain id.
 * @see https://docs.li.fi/introduction/supported-chains-and-bridges
 */
export const LIFI_CHAIN_IDS: Record<string, number> = {
  eth: 1,
  ethereum: 1,
  bsc: 56,
  base: 8453,
  /** Robinhood Chain mainnet */
  robinhood: 4663,
  sol: 1151111081099710,
  solana: 1151111081099710,
};

/** Native token placeholder LI.FI accepts for gas token on EVM / SOL. */
export const LIFI_NATIVE_TOKEN = '0x0000000000000000000000000000000000000000';

export const LIFI_SOL_NATIVE = '11111111111111111111111111111111';

export function toLifiChainId(sicChain: string): number | null {
  return LIFI_CHAIN_IDS[sicChain.toLowerCase()] ?? null;
}

export function toLifiTokenAddress(sicChain: string, token: string): string {
  const t = token.trim();
  const chain = sicChain.toLowerCase();
  if (!t || t === 'native' || t === '0x0000000000000000000000000000000000000000') {
    return chain === 'sol' || chain === 'solana' ? LIFI_SOL_NATIVE : LIFI_NATIVE_TOKEN;
  }
  // Solana wrapped SOL often passed as So111... — LI.FI may want native or WSOL; pass through.
  return t;
}

/** Chains enabled for Turnkey+LI.FI launch. */
export const TURNKEY_LIFI_LAUNCH_CHAINS = ['sol', 'robinhood', 'eth', 'bsc'] as const;
