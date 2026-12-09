export type TargetFamily = 'evm' | 'solana' | 'bitcoin' | 'question' | 'unknown';
export type TargetKind = 'wallet' | 'token' | 'contract' | 'question' | 'unknown';
export type DetectedMode = 'auto' | 'wallet' | 'token' | 'contract';

export type HeuristicClassification = {
  query: string;
  extracted?: string;
  family: TargetFamily;
  kindHint: TargetKind;
  confidence: number;
  label: string;
};

export type ChainCandidate = {
  chainId: string;
  chainName: string;
  hasCode?: boolean;
  isToken?: boolean;
  tokenName?: string;
  tokenSymbol?: string;
  source: string;
};

export type PreviewMetricTone = 'ok' | 'warn' | 'bad' | 'neutral';

export type PreviewMetric = {
  key: string;
  label: string;
  value: string;
  hint?: string;
  tone?: PreviewMetricTone;
};

export type TargetPreview = {
  kind: 'token' | 'wallet' | 'contract' | 'bitcoin' | 'question' | 'idle' | 'movers';
  title: string;
  subtitle?: string;
  address?: string;
  chainId?: string;
  chainName?: string;
  imageUrl?: string;
  priceUsd?: string;
  change24h?: number;
  confidence: number;
  security?: {
    label: string;
    tone: PreviewMetricTone;
    detail?: string;
  };
  metrics: PreviewMetric[];
  sources: string[];
  moversSide?: 'gainers' | 'losers';
  list?: Array<{
    rank: number;
    symbol: string;
    name?: string;
    address: string;
    chainId?: string;
    priceUsd?: string;
    change24h?: number;
    changeLabel?: string;
    exchange?: string;
  }>;
};

export type TargetClassification = {
  query: string;
  extracted?: string;
  family: TargetFamily;
  kind: TargetKind;
  mode: DetectedMode;
  chainId?: string;
  chainName?: string;
  confidence: number;
  label: string;
  ambiguous: boolean;
  candidates: ChainCandidate[];
  reasons: string[];
  preview?: TargetPreview;
};


const EVM_RE = /\b(0x[a-fA-F0-9]{40})\b/;
const SOLANA_RE = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/;
/** Legacy 1…/3… (26–35) or bech32 bc1… — checked before Solana (overlap at 32–35 chars). */
const BTC_RE = /\b(bc1[a-z0-9]{25,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\b/i;

export function extractEvmAddress(query: string) {
  return query.match(EVM_RE)?.[1];
}

export function extractBitcoinAddress(query: string) {
  return query.match(BTC_RE)?.[1];
}

export function looksLikeBitcoinAddress(value: string) {
  return /^(bc1[a-z0-9]{25,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/i.test(value);
}

export function extractSolanaAddress(query: string) {
  const match = query.match(SOLANA_RE)?.[1];
  if (!match || match.startsWith('0x')) return undefined;
  // Avoid matching short hex-like noise; Solana pubs are base58 without 0OIl
  if (/^[0-9]+$/.test(match)) return undefined;
  // Genesis / legacy BTC (e.g. 1A1z…34 chars) must not win as Solana
  if (looksLikeBitcoinAddress(match)) return undefined;
  return match;
}

export function looksLikeEvmAddress(value: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(value);
}

export function looksLikeSolanaAddress(value: string) {
  return (
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) &&
    !value.startsWith('0x') &&
    !looksLikeBitcoinAddress(value)
  );
}

/** Instant, offline classification from string shape. */
export function classifyHeuristically(rawQuery: string): HeuristicClassification {
  const query = rawQuery.trim();
  if (!query) {
    return {
      query,
      family: 'unknown',
      kindHint: 'unknown',
      confidence: 0,
      label: 'Empty query',
    };
  }

  const evm = extractEvmAddress(query);
  if (evm) {
    return {
      query,
      extracted: evm,
      family: 'evm',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'EVM address (chain TBD)',
    };
  }

  const sol = extractSolanaAddress(query);
  const btc = extractBitcoinAddress(query);

  // Prefer Solana for longer base58 (36–44). Keep short 1…/3… as Bitcoin.
  if (sol && looksLikeSolanaAddress(sol) && sol.length >= 36) {
    return {
      query,
      extracted: sol,
      family: 'solana',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'Solana address (wallet or mint TBD)',
    };
  }

  if (btc) {
    return {
      query,
      extracted: btc,
      family: 'bitcoin',
      kindHint: 'wallet',
      confidence: 0.75,
      label: 'Bitcoin wallet',
    };
  }

  if (sol && looksLikeSolanaAddress(sol)) {
    return {
      query,
      extracted: sol,
      family: 'solana',
      kindHint: 'unknown',
      confidence: 0.55,
      label: 'Solana address (wallet or mint TBD)',
    };
  }

  // Free-text investigation question
  if (/[a-zA-Z]{3,}/.test(query) && query.split(/\s+/).length >= 2) {
    return {
      query,
      family: 'question',
      kindHint: 'question',
      confidence: 0.7,
      label: 'Natural-language question',
    };
  }

  return {
    query,
    family: 'unknown',
    kindHint: 'unknown',
    confidence: 0.2,
    label: 'Unrecognized input',
  };
}

export function modeFromKind(kind: TargetKind): DetectedMode {
  if (kind === 'wallet') return 'wallet';
  if (kind === 'token') return 'token';
  if (kind === 'contract') return 'contract';
  return 'auto';
}
