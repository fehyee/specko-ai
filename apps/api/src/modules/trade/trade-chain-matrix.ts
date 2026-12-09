export type TradeChainCapability = {
  id: string;
  label: string;
  quoteAssets: string[];
  marketSwap: boolean;
  limitOrder: boolean;
  smartTrade: boolean;
  copyTrade: boolean;
  withdraw: boolean;
  antiMev: boolean;
  notes?: string;
};

/** Chains exposed in Trade UI / provisioning. */
export const TRADE_LAUNCH_CHAINS = ['robinhood', 'sol', 'eth', 'bsc'] as const;
export type TradeLaunchChain = (typeof TRADE_LAUNCH_CHAINS)[number];

export function isTradeLaunchChain(chain: string): boolean {
  const c = chain.toLowerCase();
  return (TRADE_LAUNCH_CHAINS as readonly string[]).includes(c);
}

/** EVM launch chains that share one Turnkey address (excluding Solana). */
export const TRADE_LAUNCH_EVM_CHAINS = ['robinhood', 'eth', 'bsc'] as const;

export function isTradeLaunchEvmChain(chain: string): boolean {
  const c = chain.toLowerCase();
  return (TRADE_LAUNCH_EVM_CHAINS as readonly string[]).includes(c);
}

/** Launch matrix: Turnkey + LI.FI (Solana also uses Jupiter). */
export const TRADE_CHAIN_MATRIX: TradeChainCapability[] = [
  {
    id: 'robinhood',
    label: 'Robinhood Chain',
    quoteAssets: ['ETH', 'USDG'],
    marketSwap: true,
    limitOrder: true,
    smartTrade: true,
    copyTrade: true,
    withdraw: true,
    antiMev: true,
    notes: 'Market, limit, TP/SL, copy, and withdraw on Robinhood Chain.',
  },
  {
    id: 'sol',
    label: 'Solana',
    quoteAssets: ['SOL', 'USDC'],
    marketSwap: true,
    limitOrder: true,
    smartTrade: true,
    copyTrade: true,
    withdraw: true,
    antiMev: true,
    notes: 'Market + limit + TP/SL + copy on Solana.',
  },
  {
    id: 'eth',
    label: 'Ethereum',
    quoteAssets: ['ETH', 'USDC'],
    marketSwap: true,
    limitOrder: true,
    smartTrade: true,
    copyTrade: false,
    withdraw: true,
    antiMev: true,
    notes: 'Market, limit, TP/SL, and withdraw on Ethereum. Copy deferred.',
  },
  {
    id: 'bsc',
    label: 'BNB Chain',
    quoteAssets: ['BNB', 'USDT'],
    marketSwap: true,
    limitOrder: true,
    smartTrade: true,
    copyTrade: false,
    withdraw: true,
    antiMev: true,
    notes: 'Market, limit, TP/SL, and withdraw on BNB Chain. Copy deferred.',
  },
];

export function getChainCapability(chain: string) {
  return TRADE_CHAIN_MATRIX.find((row) => row.id === chain.toLowerCase());
}

export function isChainEnabled(chain: string, flag?: string) {
  if (!isTradeLaunchChain(chain)) return false;
  const cap = getChainCapability(chain);
  if (!cap) return false;
  if (flag === 'smart_trade') return cap.smartTrade;
  if (flag === 'copy') return cap.copyTrade;
  return cap.marketSwap;
}
