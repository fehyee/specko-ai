/** Chains supported by DexTools movers rankings. */
export const MOVERS_CHAINS = [
  { id: 'robinhood', name: 'Robinhood', logoId: 'robinhood' },
  { id: 'ethereum', name: 'Ethereum', logoId: 'ethereum' },
  { id: 'solana', name: 'Solana', logoId: 'solana' },
  { id: 'base', name: 'Base', logoId: 'base' },
  { id: 'bsc', name: 'BNB', logoId: 'bsc' },
  { id: 'arbitrum', name: 'Arbitrum', logoId: 'arbitrum' },
  { id: 'polygon', name: 'Polygon', logoId: 'polygon' },
  { id: 'optimism', name: 'Optimism', logoId: 'optimism' },
  { id: 'avalanche', name: 'Avalanche', logoId: 'avalanche' },
  { id: 'fantom', name: 'Fantom', logoId: 'fantom' },
  { id: 'cronos', name: 'Cronos', logoId: 'cronos' },
] as const;

export type MoversChainId = (typeof MOVERS_CHAINS)[number]['id'];

export function chainLogoUrl(chainId: string) {
  const row = MOVERS_CHAINS.find((c) => c.id === chainId);
  const logoId = row?.logoId ?? chainId;
  return `https://dd.dexscreener.com/ds-data/chains/${logoId}.png`;
}
