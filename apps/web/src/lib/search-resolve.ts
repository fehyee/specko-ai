import { apiFetch } from '@/lib/api';

export type ResolveCandidate = {
  type: 'token' | 'wallet' | 'contract' | 'transaction' | 'ens';
  chain: string;
  chainId: string;
  address: string;
  symbol?: string;
  name?: string;
  confidence: number;
  liquidityUsd?: number;
  volume24hUsd?: number;
  marketCapUsd?: number;
  marketCapRank?: number | null;
  imageUrl?: string;
  source: string;
  reason?: string;
};

export type ResolveResult = {
  query: string;
  intent: 'address' | 'ens' | 'token_name' | 'question' | 'unknown';
  resolved: ResolveCandidate | null;
  candidates: ResolveCandidate[];
  requiresUserSelection: boolean;
  reasons: string[];
};

export class ResolveSelectionRequiredError extends Error {
  readonly code = 'RESOLVE_SELECTION_REQUIRED';
  readonly resolution: ResolveResult;

  constructor(resolution: ResolveResult, message?: string) {
    super(message || 'Ambiguous target — select an entity to continue');
    this.name = 'ResolveSelectionRequiredError';
    this.resolution = resolution;
    // Ensure `instanceof` survives minification / multi-chunk copies.
    Object.setPrototypeOf(this, ResolveSelectionRequiredError.prototype);
  }
}

export class ResolveNoMatchError extends Error {
  readonly code = 'RESOLVE_NO_MATCH';
  readonly resolution: ResolveResult;

  constructor(resolution: ResolveResult, message?: string) {
    super(message || 'Could not resolve target');
    this.name = 'ResolveNoMatchError';
    this.resolution = resolution;
    Object.setPrototypeOf(this, ResolveNoMatchError.prototype);
  }
}

export function isResolveSelectionRequiredError(
  err: unknown,
): err is ResolveSelectionRequiredError {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; name?: string; resolution?: ResolveResult };
  return (
    e.code === 'RESOLVE_SELECTION_REQUIRED' ||
    e.name === 'ResolveSelectionRequiredError' ||
    Boolean(e.resolution?.requiresUserSelection && e.resolution.candidates?.length)
  );
}

export function isResolveNoMatchError(err: unknown): err is ResolveNoMatchError {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; name?: string };
  return e.code === 'RESOLVE_NO_MATCH' || e.name === 'ResolveNoMatchError';
}

export function getErrorResolution(err: unknown): ResolveResult | null {
  if (!err || typeof err !== 'object') return null;
  const resolution = (err as { resolution?: ResolveResult }).resolution;
  return resolution ?? null;
}

export async function resolveQuery(input: {
  query: string;
  selectedAddress?: string;
  selectedChain?: string;
  selectedType?: string;
}): Promise<ResolveResult> {
  const response = await apiFetch('/resolve', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`Resolve failed (${response.status})`);
  }
  const json = (await response.json()) as { success: boolean; data: ResolveResult };
  return json.data;
}

export function formatUsdCompact(value?: number) {
  if (value == null || !Number.isFinite(value)) return null;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}
