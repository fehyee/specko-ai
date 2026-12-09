import { LIFI_NATIVE_TOKEN } from './lifi/lifi-chains';
import {
  ROBINHOOD_KNOWN_ERC20,
  ROBINHOOD_NATIVE,
  ROBINHOOD_USDG,
  ROBINHOOD_WETH,
  resolveRobinhoodToken,
} from './robinhood/robinhood-tokens';

/** Ethereum mainnet cash / wrap tokens we probe for balances. */
export const ETH_KNOWN_ERC20: Array<{ address: string; symbol: string; decimals: number }> = [
  { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6 },
  { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6 },
  { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH', decimals: 18 },
];

/** BNB Chain cash / wrap tokens we probe for balances. */
export const BSC_KNOWN_ERC20: Array<{ address: string; symbol: string; decimals: number }> = [
  { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', decimals: 18 },
  { address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', symbol: 'USDC', decimals: 18 },
  { address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', symbol: 'WBNB', decimals: 18 },
];

export function knownErc20ForChain(chain: string): Array<{
  address: string;
  symbol: string;
  decimals: number;
}> {
  const c = chain.toLowerCase();
  if (c === 'robinhood') return ROBINHOOD_KNOWN_ERC20;
  if (c === 'eth' || c === 'ethereum') return ETH_KNOWN_ERC20;
  if (c === 'bsc') return BSC_KNOWN_ERC20;
  return [];
}

export function nativeSymbolForEvmChain(chain: string): { symbol: string; name: string } {
  const c = chain.toLowerCase();
  if (c === 'bsc') return { symbol: 'BNB', name: 'BNB' };
  if (c === 'robinhood') return { symbol: 'ETH', name: 'Ether' };
  return { symbol: 'ETH', name: 'Ether' };
}

export type ResolvedEvmWithdrawToken =
  | { kind: 'native'; symbol: string }
  | { kind: 'erc20'; address: string; symbol: string; decimals: number };

/** Resolve withdraw token for launch EVM chains (native, known symbol, or 0x). */
export function resolveEvmWithdrawToken(
  chain: string,
  tokenKey: string,
): ResolvedEvmWithdrawToken | null {
  const c = chain.toLowerCase();
  const key = tokenKey.trim().toLowerCase();
  if (c === 'robinhood') {
    const rh = resolveRobinhoodToken(key);
    if (!rh) return null;
    if (rh.kind === 'native') return { kind: 'native', symbol: 'ETH' };
    return {
      kind: 'erc20',
      address: rh.address,
      symbol: rh.symbol ?? 'TOKEN',
      decimals: rh.decimals,
    };
  }

  if (c === 'eth' || c === 'ethereum') {
    if (!key || key === 'eth' || key === 'native' || key === LIFI_NATIVE_TOKEN.toLowerCase()) {
      return { kind: 'native', symbol: 'ETH' };
    }
    if (key.startsWith('0x') && key.length === 42) {
      const known = ETH_KNOWN_ERC20.find((t) => t.address.toLowerCase() === key);
      return {
        kind: 'erc20',
        address: key,
        symbol: known?.symbol ?? 'TOKEN',
        decimals: known?.decimals ?? 18,
      };
    }
    const bySym = ETH_KNOWN_ERC20.find((t) => t.symbol.toLowerCase() === key);
    if (bySym) {
      return {
        kind: 'erc20',
        address: bySym.address,
        symbol: bySym.symbol,
        decimals: bySym.decimals,
      };
    }
    return null;
  }

  if (c === 'bsc') {
    if (!key || key === 'bnb' || key === 'native' || key === LIFI_NATIVE_TOKEN.toLowerCase()) {
      return { kind: 'native', symbol: 'BNB' };
    }
    if (key.startsWith('0x') && key.length === 42) {
      const known = BSC_KNOWN_ERC20.find((t) => t.address.toLowerCase() === key);
      return {
        kind: 'erc20',
        address: key,
        symbol: known?.symbol ?? 'TOKEN',
        decimals: known?.decimals ?? 18,
      };
    }
    const bySym = BSC_KNOWN_ERC20.find((t) => t.symbol.toLowerCase() === key);
    if (bySym) {
      return {
        kind: 'erc20',
        address: bySym.address,
        symbol: bySym.symbol,
        decimals: bySym.decimals,
      };
    }
    return null;
  }

  return null;
}

export {
  ROBINHOOD_NATIVE,
  ROBINHOOD_USDG,
  ROBINHOOD_WETH,
};
