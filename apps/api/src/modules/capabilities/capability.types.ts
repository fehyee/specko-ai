export type CapabilitySource =
  | 'nansen'
  | 'gmgn'
  | 'dextools'
  | 'bitquery'
  | 'ethplorer'
  | 'coinstats'
  | 'coingecko'
  | 'goplus'
  | 'helius'
  | 'breadcrumbs'
  | 'lunarcrush'
  | 'resolve'
  | 'none';

export type CapabilityResult<T = unknown> = {
  ok: boolean;
  capability: string;
  source: CapabilitySource;
  degraded: boolean;
  reason?: string;
  attempts: Array<{ source: CapabilitySource; ok: boolean; error?: string }>;
  data: T | null;
  error?: string;
};

export const DEXTOOLS_MOVER_CHAINS = [
  'ethereum',
  'ether',
  'solana',
  'base',
  'bsc',
  'arbitrum',
  'polygon',
  'optimism',
  'avalanche',
  'fantom',
  'cronos',
  'robinhood',
] as const;

export function normalizeMoverChain(chain: string): string {
  const key = chain.trim().toLowerCase();
  if (key === 'ether' || key === 'eth') return 'ethereum';
  if (key === 'bnb' || key === 'binance') return 'bsc';
  if (key === 'avax') return 'avalanche';
  if (key === 'matic') return 'polygon';
  // Only when the tool/arg explicitly passes these — not free-text parse
  if (key === 'hood' || key === 'rh' || key === 'robin hood') return 'robinhood';
  return key;
}

export function isDexToolsMoverChain(chain: string) {
  const n = normalizeMoverChain(chain);
  return (DEXTOOLS_MOVER_CHAINS as readonly string[]).includes(n) || n === 'ether';
}

/** Chains offered when an unmarked 0x address needs the user to pick. */
export const EVM_USER_CHAIN_CHOICES = [
  'ethereum',
  'base',
  'arbitrum',
  'bsc',
  'polygon',
  'optimism',
  'robinhood',
] as const;

export function isEvmAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/i.test(value.trim());
}

/**
 * Resolve chain for address-scoped tools.
 * Never invent ethereum for unmarked 0x — prefer user text hint, then active entity,
 * then an explicit chain arg only when it is not an unmarked EVM guess path.
 */
export function resolveRequiredChain(input: {
  chainArg?: unknown;
  chainIdArg?: unknown;
  activeChain?: string | null;
  activeAddress?: string | null;
  address?: string | null;
  userText?: string | null;
  /** When true, trust chainArg even for EVM (user picked via resolve_target selectedChain). */
  trustChainArg?: boolean;
}):
  | { ok: true; chain: string; source: 'hint' | 'active' | 'arg' }
  | { ok: false; address?: string; choices: readonly string[] } {
  const address = (input.address ?? '').trim();
  const activeAddress = (input.activeAddress ?? '').trim();
  const activeChain = (input.activeChain ?? '').trim();

  const hint = input.userText ? parseChainHint(input.userText) : null;
  if (hint) {
    return { ok: true, chain: normalizeMoverChain(hint.chainId), source: 'hint' };
  }

  if (
    activeChain &&
    (!address ||
      !activeAddress ||
      address.toLowerCase() === activeAddress.toLowerCase())
  ) {
    return { ok: true, chain: normalizeMoverChain(activeChain), source: 'active' };
  }

  const fromArgRaw =
    (typeof input.chainArg === 'string' && input.chainArg.trim()) ||
    (typeof input.chainIdArg === 'string' && input.chainIdArg.trim()) ||
    '';
  if (fromArgRaw) {
    const chain = normalizeMoverChain(fromArgRaw);
    // Unmarked EVM: do not trust model-invented chain (almost always ethereum).
    if (address && isEvmAddress(address) && !input.trustChainArg) {
      return { ok: false, address, choices: EVM_USER_CHAIN_CHOICES };
    }
    return { ok: true, chain, source: 'arg' };
  }

  if (address && isEvmAddress(address)) {
    return { ok: false, address, choices: EVM_USER_CHAIN_CHOICES };
  }

  if (activeChain) {
    return { ok: true, chain: normalizeMoverChain(activeChain), source: 'active' };
  }

  return { ok: false, address: address || undefined, choices: EVM_USER_CHAIN_CHOICES };
}

/**
 * Explicit chain mentions in free text.
 * Keep Robinhood aliases strict — never treat bare "hood"/"rh" as a chain hint
 * (those are too easy to false-positive). Unmarked 0x must ask the user.
 */
const CHAIN_HINT_ALIASES: Array<{ chainId: string; name: string; aliases: string[] }> = [
  { chainId: 'robinhood', name: 'Robinhood', aliases: ['robinhood', 'robin hood'] },
  { chainId: 'ethereum', name: 'Ethereum', aliases: ['ethereum', 'ether'] },
  { chainId: 'solana', name: 'Solana', aliases: ['solana'] },
  { chainId: 'arbitrum', name: 'Arbitrum', aliases: ['arbitrum', 'arb'] },
  { chainId: 'optimism', name: 'Optimism', aliases: ['optimism'] },
  { chainId: 'polygon', name: 'Polygon', aliases: ['polygon', 'matic'] },
  { chainId: 'avalanche', name: 'Avalanche', aliases: ['avalanche', 'avax'] },
  { chainId: 'base', name: 'Base', aliases: ['base'] },
  { chainId: 'bsc', name: 'BNB Chain', aliases: ['bnb chain', 'binance', 'bnb', 'bsc'] },
  // Short tickers last so they don't steal longer phrases
  { chainId: 'ethereum', name: 'Ethereum', aliases: ['eth'] },
  { chainId: 'solana', name: 'Solana', aliases: ['sol'] },
];

const CHAIN_HINT_FLAT = CHAIN_HINT_ALIASES.flatMap((entry) =>
  entry.aliases
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((alias) => ({ alias, chainId: entry.chainId, name: entry.name })),
).sort((a, b) => b.alias.length - a.alias.length);

/** Detect an explicit chain mention in user text (e.g. “on Robinhood”, “hood 0x…”). */
export function parseChainHint(raw: string): { chainId: string; name: string } | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return null;
  for (const entry of CHAIN_HINT_FLAT) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      return { chainId: entry.chainId, name: entry.name };
    }
  }
  return null;
}

export function displayChainName(chainId: string): string {
  const n = normalizeMoverChain(chainId);
  const hit = CHAIN_HINT_ALIASES.find((e) => e.chainId === n);
  return hit?.name ?? chainId;
}
