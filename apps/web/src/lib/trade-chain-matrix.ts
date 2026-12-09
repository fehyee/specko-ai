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

export type TradeChainMatrixResponse = {
  chains: TradeChainCapability[];
  gmgnHandoffUrl: string;
};

/** Keep in sync with apps/api trade-chain-matrix. */
export const TRADE_LAUNCH_CHAINS = ['robinhood', 'sol', 'eth', 'bsc'] as const;

export function isTradeLaunchChain(chain: string): boolean {
  const c = chain.toLowerCase();
  return (TRADE_LAUNCH_CHAINS as readonly string[]).includes(c);
}

export const TRADE_LAUNCH_EVM_CHAINS = ['robinhood', 'eth', 'bsc'] as const;

export function isTradeLaunchEvmChain(chain: string): boolean {
  const c = chain.toLowerCase();
  return (TRADE_LAUNCH_EVM_CHAINS as readonly string[]).includes(c);
}

/** Keep in sync with apps/api trade-chain-matrix. */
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

export function filterTradeLaunchWallets<T extends { chain: string }>(wallets: T[]): T[] {
  const rank = (chain: string) => {
    const index = (TRADE_LAUNCH_CHAINS as readonly string[]).indexOf(chain.toLowerCase());
    return index === -1 ? TRADE_LAUNCH_CHAINS.length : index;
  };
  return wallets
    .filter((w) => isTradeLaunchChain(w.chain))
    .slice()
    .sort((a, b) => rank(a.chain) - rank(b.chain));
}
