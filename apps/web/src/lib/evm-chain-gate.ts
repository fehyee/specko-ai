import type { ResolveCandidate, ResolveResult } from '@/lib/search-resolve';

/** Chains offered when an unmarked 0x needs clarification. */
export const EVM_CHAIN_PICKER = [
  { id: 'robinhood', name: 'Robinhood' },
  { id: 'ethereum', name: 'Ethereum' },
  { id: 'base', name: 'Base' },
  { id: 'arbitrum', name: 'Arbitrum' },
  { id: 'bsc', name: 'BNB Chain' },
  { id: 'polygon', name: 'Polygon' },
  { id: 'optimism', name: 'Optimism' },
] as const;

const EVM_RE = /\b(0x[a-fA-F0-9]{40})\b/i;

/** Explicit chain mentions — keep Robinhood aliases strict (no bare hood/rh). */
const CHAIN_HINT_ALIASES: Array<{ chainId: string; aliases: string[] }> = [
  { chainId: 'robinhood', aliases: ['robinhood', 'robin hood'] },
  { chainId: 'ethereum', aliases: ['ethereum', 'ether'] },
  { chainId: 'solana', aliases: ['solana'] },
  { chainId: 'arbitrum', aliases: ['arbitrum', 'arb'] },
  { chainId: 'optimism', aliases: ['optimism'] },
  { chainId: 'polygon', aliases: ['polygon', 'matic'] },
  { chainId: 'avalanche', aliases: ['avalanche', 'avax'] },
  { chainId: 'base', aliases: ['base'] },
  { chainId: 'bsc', aliases: ['bnb chain', 'binance', 'bnb', 'bsc'] },
  { chainId: 'ethereum', aliases: ['eth'] },
  { chainId: 'solana', aliases: ['sol'] },
];

const CHAIN_HINT_FLAT = CHAIN_HINT_ALIASES.flatMap((entry) =>
  entry.aliases
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((alias) => ({ alias, chainId: entry.chainId })),
).sort((a, b) => b.alias.length - a.alias.length);

export function extractEvmAddress(text: string): string | null {
  const m = text.match(EVM_RE);
  return m?.[1] ?? null;
}

export function looksLikeEvmAddress(value: string) {
  return /^0x[a-fA-F0-9]{40}$/i.test(value.trim());
}

export function parseExplicitChainHint(raw: string): { chainId: string } | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return null;
  for (const entry of CHAIN_HINT_FLAT) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      return { chainId: entry.chainId };
    }
  }
  return null;
}

export function chainDisplayName(chainId: string) {
  return EVM_CHAIN_PICKER.find((c) => c.id === chainId)?.name ?? chainId;
}

export function hasExplicitEvmSelection(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (parseExplicitChainHint(trimmed)) return true;
  if (/\bas\s+(wallet|token|contract)\b/i.test(trimmed)) return true;
  return false;
}

/**
 * True when the message contains an unmarked 0x that still needs a chain/type pick.
 * If they pasted a 0x without naming a chain, ALWAYS clarify — even if the session
 * already "knows" this address (it may also be a token on another chain).
 * Follow-ups without an address use activeToken/knownEntity separately.
 */
export function needsEvmChainClarification(
  text: string,
  _known?: { address?: string | null; chain?: string | null } | null,
): { needed: true; address: string } | { needed: false } {
  const address = extractEvmAddress(text);
  if (!address) return { needed: false };
  if (hasExplicitEvmSelection(text)) return { needed: false };
  return { needed: true, address };
}

/** Append an explicit chain (and type when known) so backend tools can proceed. */
export function withExplicitChain(text: string, chainId: string) {
  const name = chainDisplayName(chainId);
  const trimmed = text.trim();
  if (parseExplicitChainHint(trimmed)) return trimmed;
  return `${trimmed} on ${name}`;
}

export function withExplicitSelection(
  text: string,
  candidate: {
    chainId: string;
    type: string;
    symbol?: string;
    name?: string;
  },
) {
  const name = chainDisplayName(candidate.chainId);
  const trimmed = text.trim();
  if (candidate.type === 'token') {
    const label = candidate.symbol || candidate.name || 'token';
    return `${trimmed} as token ${label} on ${name}`;
  }
  if (candidate.type === 'contract') {
    return `${trimmed} as contract on ${name}`;
  }
  return `${trimmed} as wallet on ${name}`;
}

/** Build a resolve-shaped payload for the shared chain picker UI (fallback). */
export function buildEvmChainResolution(query: string, address: string): ResolveResult {
  const candidates: ResolveCandidate[] = EVM_CHAIN_PICKER.map((row) => ({
    type: 'wallet',
    chain: row.name,
    chainId: row.id,
    address,
    confidence: 0.5,
    source: 'heuristic',
    reason: `Same 0x address may exist on ${row.name} — confirm chain`,
  }));
  return {
    query,
    intent: 'address',
    resolved: null,
    candidates,
    requiresUserSelection: true,
    reasons: ['evm:address:ambiguous_chain'],
  };
}

function mergeCandidates(...lists: ResolveCandidate[][]): ResolveCandidate[] {
  const out: ResolveCandidate[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    for (const c of list) {
      const key = `${c.type}:${c.chainId}:${c.address.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
  }
  const typeRank = (t: string) =>
    t === 'token' ? 3 : t === 'wallet' ? 2 : t === 'contract' ? 1 : 0;
  out.sort((a, b) => {
    const tr = typeRank(b.type) - typeRank(a.type);
    if (tr !== 0) return tr;
    return b.confidence - a.confidence;
  });
  return out;
}

/**
 * Sync merge from resolve payload.
 * Keep all Dex/API tokens + all probed wallet siblings — do not collapse to
 * “tokens + Ethereum only.”
 */
export function expandEvmPickerCandidates(
  query: string,
  address: string,
  resolution: ResolveResult,
): ResolveCandidate[] {
  const incoming = resolution.candidates ?? [];
  const tokensOrContracts = incoming.filter(
    (c) => c.type === 'token' || c.type === 'contract',
  );
  const wallets = incoming.filter((c) => c.type === 'wallet');
  const chainIds = new Set(incoming.map((c) => c.chainId));

  if (tokensOrContracts.length > 0 || wallets.length > 1 || chainIds.size > 1) {
    return mergeCandidates(tokensOrContracts, wallets);
  }

  if (wallets.length === 1 && tokensOrContracts.length === 0) {
    // Thin single-wallet resolve — expand to full chain list so we never
    // show a one-option picker; caller may Dex-enrich on top.
    return buildEvmChainResolution(query, address).candidates;
  }

  if (incoming.length > 0) return incoming;
  return buildEvmChainResolution(query, address).candidates;
}

/** Dex token hits via Next route (works even when Railway resolve is stale). */
async function fetchDexTokenCandidates(address: string): Promise<ResolveCandidate[]> {
  try {
    const response = await fetch(`/api/dex-token/${encodeURIComponent(address)}`, {
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as {
      success?: boolean;
      data?: ResolveCandidate[];
    };
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/**
 * Build picker rows: all Dex token hits + all probed wallets (multi-chain siblings).
 */
export async function enrichEvmPickerCandidates(
  query: string,
  address: string,
  resolution: ResolveResult,
): Promise<ResolveCandidate[]> {
  const fromResolve = expandEvmPickerCandidates(query, address, resolution);
  const resolveTokens = fromResolve.filter(
    (c) => c.type === 'token' || c.type === 'contract',
  );
  const resolveWallets = fromResolve.filter((c) => c.type === 'wallet');

  const dexTokens = await fetchDexTokenCandidates(address);
  const merged = mergeCandidates(dexTokens, resolveTokens, resolveWallets);

  if (merged.some((c) => c.type === 'token' || c.type === 'contract') || merged.length > 1) {
    return merged;
  }

  // Still thin after Dex — full chain wallet list
  return buildEvmChainResolution(query, address).candidates;
}

export function entityTypeLabel(type: string) {
  if (type === 'token') return 'Token';
  if (type === 'contract') return 'Contract';
  if (type === 'ens') return 'ENS';
  if (type === 'transaction') return 'Transaction';
  return 'Wallet';
}
