const CHAIN_ALIASES: Record<string, string> = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  mainnet: 'ethereum',
  ether: 'ethereum',
  bsc: 'bsc',
  bnb: 'bsc',
  binance: 'bsc',
  'bnb chain': 'bsc',
  base: 'base',
  arbitrum: 'arbitrum',
  arb: 'arbitrum',
  polygon: 'polygon',
  matic: 'polygon',
  optimism: 'optimism',
  op: 'optimism',
  avalanche: 'avalanche',
  avax: 'avalanche',
  fantom: 'fantom',
  ftm: 'fantom',
  solana: 'solana',
  sol: 'solana',
  scroll: 'scroll',
  linea: 'linea',
  zksync: 'zksync',
  zk: 'zksync',
  mantle: 'mantle',
  ronin: 'ronin',
  blast: 'blast',
  unichain: 'unichain',
  hyperevm: 'hyperevm',
  hyperliquid: 'hyperevm',
  hyper: 'hyperevm',
  robinhood: 'robinhood',
  hood: 'robinhood',
  rh: 'robinhood',
  'robin hood': 'robinhood',
  'robinhood chain': 'robinhood',
  'hood chain': 'robinhood',
  sei: 'sei',
  sonic: 'sonic',
  plasma: 'plasma',
  cronos: 'cronos',
  cro: 'cronos',
};

type ExplorerSpec = {
  name: string;
  address: (value: string) => string;
  tx: (value: string) => string;
};

const EXPLORERS: Record<string, ExplorerSpec> = {
  ethereum: {
    name: 'Etherscan',
    address: (v) => `https://etherscan.io/address/${v}`,
    tx: (v) => `https://etherscan.io/tx/${v}`,
  },
  bsc: {
    name: 'BscScan',
    address: (v) => `https://bscscan.com/address/${v}`,
    tx: (v) => `https://bscscan.com/tx/${v}`,
  },
  base: {
    name: 'Basescan',
    address: (v) => `https://basescan.org/address/${v}`,
    tx: (v) => `https://basescan.org/tx/${v}`,
  },
  arbitrum: {
    name: 'Arbiscan',
    address: (v) => `https://arbiscan.io/address/${v}`,
    tx: (v) => `https://arbiscan.io/tx/${v}`,
  },
  polygon: {
    name: 'Polygonscan',
    address: (v) => `https://polygonscan.com/address/${v}`,
    tx: (v) => `https://polygonscan.com/tx/${v}`,
  },
  optimism: {
    name: 'Optimistic Etherscan',
    address: (v) => `https://optimistic.etherscan.io/address/${v}`,
    tx: (v) => `https://optimistic.etherscan.io/tx/${v}`,
  },
  avalanche: {
    name: 'Snowtrace',
    address: (v) => `https://snowtrace.io/address/${v}`,
    tx: (v) => `https://snowtrace.io/tx/${v}`,
  },
  fantom: {
    name: 'FtmScan',
    address: (v) => `https://ftmscan.com/address/${v}`,
    tx: (v) => `https://ftmscan.com/tx/${v}`,
  },
  solana: {
    name: 'Solscan',
    address: (v) => `https://solscan.io/account/${v}`,
    tx: (v) => `https://solscan.io/tx/${v}`,
  },
  scroll: {
    name: 'Scrollscan',
    address: (v) => `https://scrollscan.com/address/${v}`,
    tx: (v) => `https://scrollscan.com/tx/${v}`,
  },
  linea: {
    name: 'Lineascan',
    address: (v) => `https://lineascan.build/address/${v}`,
    tx: (v) => `https://lineascan.build/tx/${v}`,
  },
  zksync: {
    name: 'zkSync Era Explorer',
    address: (v) => `https://explorer.zksync.io/address/${v}`,
    tx: (v) => `https://explorer.zksync.io/tx/${v}`,
  },
  mantle: {
    name: 'Mantlescan',
    address: (v) => `https://mantlescan.xyz/address/${v}`,
    tx: (v) => `https://mantlescan.xyz/tx/${v}`,
  },
  ronin: {
    name: 'Ronin Explorer',
    address: (v) => `https://app.roninchain.com/address/${v}`,
    tx: (v) => `https://app.roninchain.com/tx/${v}`,
  },
  blast: {
    name: 'Blastscan',
    address: (v) => `https://blastscan.io/address/${v}`,
    tx: (v) => `https://blastscan.io/tx/${v}`,
  },
  unichain: {
    name: 'Uniscan',
    address: (v) => `https://uniscan.xyz/address/${v}`,
    tx: (v) => `https://uniscan.xyz/tx/${v}`,
  },
  hyperevm: {
    name: 'HyperEVMScan',
    address: (v) => `https://hyperevmscan.io/address/${v}`,
    tx: (v) => `https://hyperevmscan.io/tx/${v}`,
  },
  cronos: {
    name: 'Cronoscan',
    address: (v) => `https://cronoscan.com/address/${v}`,
    tx: (v) => `https://cronoscan.com/tx/${v}`,
  },
  sei: {
    name: 'SeiTrace',
    address: (v) => `https://seitrace.com/address/${v}`,
    tx: (v) => `https://seitrace.com/tx/${v}`,
  },
  sonic: {
    name: 'SonicScan',
    address: (v) => `https://sonicscan.org/address/${v}`,
    tx: (v) => `https://sonicscan.org/tx/${v}`,
  },
  robinhood: {
    name: 'Robinhood Blockscout',
    address: (v) => `https://robinhoodchain.blockscout.com/address/${v}`,
    tx: (v) => `https://robinhoodchain.blockscout.com/tx/${v}`,
  },
};

const CHAIN_FIND_RE = new RegExp(
  `\\b(${Object.keys(CHAIN_ALIASES)
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'i',
);

export function normalizeExplorerChain(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const key = raw.trim().toLowerCase().replace(/[_-]+/g, ' ');
  return CHAIN_ALIASES[key] ?? (EXPLORERS[key] ? key : null);
}

export function inferChainFromText(text: string): string | null {
  const m = text.match(CHAIN_FIND_RE);
  if (!m?.[1]) return null;
  return normalizeExplorerChain(m[1]);
}

export function looksLikeTxHash(value: string) {
  return /^0x[a-fA-F0-9]{64}$/.test(value.trim());
}

export function looksLikeEvmAddress(value: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

export function looksLikeSolanaAddress(value: string) {
  const v = value.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return false;
  if (/^\d+$/.test(v) || /^0x/i.test(v)) return false;
  if (v.length >= 40) return true;
  return /[A-Z]/.test(v) && /[a-z]/.test(v);
}

export function looksLikeExplorerValue(value: string) {
  const v = value.trim();
  return looksLikeTxHash(v) || looksLikeEvmAddress(v) || looksLikeSolanaAddress(v);
}

export function resolveExplorerLink(input: {
  value: string;
  kind?: 'address' | 'tx';
  chain?: string | null;
  nearbyText?: string | null;
}): { href: string; label: string; chain: string } | null {
  const value = input.value.trim();
  if (!looksLikeExplorerValue(value)) return null;

  const isTx = input.kind === 'tx' || looksLikeTxHash(value);
  const nearby = input.nearbyText ?? '';
  const inferred =
    (value && nearby
      ? inferChainFromText(windowAround(nearby, value))
      : null) ||
    inferChainFromText(nearby) ||
    normalizeExplorerChain(input.chain);

  const chain = looksLikeSolanaAddress(value)
    ? 'solana'
    : inferred || 'ethereum';

  const spec = EXPLORERS[chain] ?? EXPLORERS.ethereum;
  if (!spec) return null;
  const href = isTx ? spec.tx(value) : spec.address(value);
  return { href, label: spec.name, chain };
}

function windowAround(text: string, value: string) {
  const idx = text.toLowerCase().indexOf(value.toLowerCase());
  if (idx < 0) return text;
  return text.slice(Math.max(0, idx - 96), idx + value.length + 96);
}
