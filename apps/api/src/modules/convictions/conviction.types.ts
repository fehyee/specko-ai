export const SIZE_MODES = ['hidden', 'bucket', 'exact'] as const;
export type ConvictionSizeMode = (typeof SIZE_MODES)[number];

export type ConvictionDisclosure = {
  sizeMode: ConvictionSizeMode;
  liveStatus: boolean;
  showPnl: boolean;
  note: string | null;
};

export type ConvictionSizeView =
  | { mode: 'hidden' }
  | { mode: 'bucket'; label: string }
  | { mode: 'exact'; usd: number };

export type ConvictionHoldingView = 'holding' | 'exited' | 'frozen' | null;

export type PublicConvictionDto = {
  slug: string;
  handle: string;
  token: {
    symbol: string;
    name: string | null;
    mint: string;
    chain: string;
  };
  boughtAt: string;
  calledAt: string;
  size: ConvictionSizeView;
  holding: ConvictionHoldingView;
  pnlPct: number | null;
  /** Live mark when available (DexTools). */
  priceUsd: number | null;
  /** Live market cap when available (DexTools). */
  marketCapUsd: number | null;
  note: string | null;
  verified: true;
  fingerprint: string;
  status: 'ACTIVE' | 'EXITED';
};

export type OwnerConvictionDto = PublicConvictionDto & {
  id: string;
  publicUrl: string;
  disclosure: ConvictionDisclosure;
  revoked: boolean;
};

export type ConvictionLeaderboardCallerDto = {
  rank: number;
  handle: string;
  calls: number;
  bestPnlPct: number | null;
  avgPnlPct: number | null;
  bestSymbol: string | null;
};

export type ConvictionLeaderboardDto = {
  callers: ConvictionLeaderboardCallerDto[];
  calls: Array<PublicConvictionDto & { rank: number }>;
};

export type CallableFillDto = {
  id: string;
  chain: string;
  tokenMint: string;
  tokenSymbol: string;
  costUsd: number | null;
  filledAt: string;
  alreadyCalled: boolean;
  convictionSlug: string | null;
};
