/** Canonical Robinhood Chain (4663) tokens used for balances / withdraw / cash. */
export const ROBINHOOD_USDG = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168';
export const ROBINHOOD_WETH = '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73';
export const ROBINHOOD_NATIVE = '0x0000000000000000000000000000000000000000';

export const ROBINHOOD_KNOWN_ERC20: Array<{
  address: string;
  symbol: string;
  decimals: number;
}> = [
  { address: ROBINHOOD_USDG, symbol: 'USDG', decimals: 6 },
  { address: ROBINHOOD_WETH, symbol: 'WETH', decimals: 18 },
];

const BY_SYMBOL = new Map(
  ROBINHOOD_KNOWN_ERC20.map((t) => [t.symbol.toLowerCase(), t] as const),
);

export function resolveRobinhoodToken(tokenKey: string): {
  kind: 'native' | 'erc20';
  address: string;
  symbol: string;
  decimals: number;
} | null {
  const key = tokenKey.trim().toLowerCase();
  if (!key) return null;
  if (key === 'eth' || key === 'native') {
    return {
      kind: 'native',
      address: ROBINHOOD_NATIVE,
      symbol: 'ETH',
      decimals: 18,
    };
  }
  const known = BY_SYMBOL.get(key);
  if (known) {
    return {
      kind: 'erc20',
      address: known.address,
      symbol: known.symbol,
      decimals: known.decimals,
    };
  }
  if (/^0x[a-f0-9]{40}$/.test(key)) {
    const meta = ROBINHOOD_KNOWN_ERC20.find((t) => t.address.toLowerCase() === key);
    return {
      kind: 'erc20',
      address: meta?.address ?? key,
      symbol: meta?.symbol ?? 'TOKEN',
      decimals: meta?.decimals ?? 18,
    };
  }
  return null;
}

export function isRobinhoodCashToken(address: string): boolean {
  const a = address.trim().toLowerCase();
  return (
    a === ROBINHOOD_NATIVE.toLowerCase() ||
    a === ROBINHOOD_USDG.toLowerCase() ||
    a === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
  );
}
