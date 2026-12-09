export type ResolvedEntityType = 'token' | 'wallet' | 'contract' | 'transaction' | 'ens';

export type ResolveCandidate = {
  type: ResolvedEntityType;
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
