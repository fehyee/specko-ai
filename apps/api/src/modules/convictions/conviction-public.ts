import type {
  ConvictionDisclosure,
  ConvictionHoldingView,
  ConvictionSizeView,
  PublicConvictionDto,
} from './conviction.types';
import { fingerprintFromHash } from './conviction-crypto';

const BUCKETS: Array<{ max: number; label: string }> = [
  { max: 100, label: '<$100' },
  { max: 1000, label: '$100–$1k' },
  { max: 5000, label: '$1k–$5k' },
  { max: 25000, label: '$5k–$25k' },
];

export function sizeBucketLabel(usd: number | null | undefined): string | null {
  if (usd == null || !Number.isFinite(usd) || usd < 0) return null;
  for (const bucket of BUCKETS) {
    if (usd < bucket.max) return bucket.label;
  }
  return '$25k+';
}

export function publicAppOrigin(): string {
  const raw = process.env.APP_URL?.trim() || 'http://localhost:3000';
  return raw.replace(/\/$/, '');
}

export function normalizeDisclosure(
  raw: Partial<ConvictionDisclosure> | null | undefined,
): ConvictionDisclosure {
  const sizeMode = raw?.sizeMode;
  const noteRaw = typeof raw?.note === 'string' ? raw.note.trim().slice(0, 280) : '';
  return {
    sizeMode: sizeMode === 'hidden' || sizeMode === 'exact' || sizeMode === 'bucket' ? sizeMode : 'bucket',
    liveStatus: raw?.liveStatus !== false,
    showPnl: raw?.showPnl === true,
    note: noteRaw.length > 0 ? noteRaw : null,
  };
}

export function sizeView(
  disclosure: ConvictionDisclosure,
  costUsd: number | null,
): ConvictionSizeView {
  if (disclosure.sizeMode === 'hidden') return { mode: 'hidden' };
  if (disclosure.sizeMode === 'exact' && costUsd != null && Number.isFinite(costUsd)) {
    return { mode: 'exact', usd: Number(costUsd.toFixed(2)) };
  }
  const label = sizeBucketLabel(costUsd);
  if (label) return { mode: 'bucket', label };
  return { mode: 'hidden' };
}

export function toPublicDto(input: {
  slug: string;
  handle: string;
  chain: string;
  tokenMint: string;
  tokenSymbol: string;
  tokenName: string | null;
  boughtAt: Date;
  calledAt: Date;
  costUsd: number | null;
  disclosure: ConvictionDisclosure;
  holding: ConvictionHoldingView;
  pnlPct: number | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  payloadHash: string;
  status: 'ACTIVE' | 'EXITED';
}): PublicConvictionDto {
  const disclosure = input.disclosure;
  return {
    slug: input.slug,
    handle: input.handle,
    token: {
      symbol: input.tokenSymbol,
      name: input.tokenName,
      mint: input.tokenMint,
      chain: input.chain,
    },
    boughtAt: input.boughtAt.toISOString(),
    calledAt: input.calledAt.toISOString(),
    size: sizeView(disclosure, input.costUsd),
    holding: disclosure.liveStatus ? input.holding : 'frozen',
    pnlPct: disclosure.liveStatus && disclosure.showPnl ? input.pnlPct : null,
    priceUsd: input.priceUsd,
    marketCapUsd: input.marketCapUsd,
    note: disclosure.note,
    verified: true,
    fingerprint: fingerprintFromHash(input.payloadHash),
    status: input.status,
  };
}
