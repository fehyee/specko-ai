import { createHmac, createHash, randomBytes } from 'node:crypto';

import type { ConvictionDisclosure } from './conviction.types';

export function newConvictionSlug(): string {
  return randomBytes(16).toString('base64url');
}

export function signingSecret(): string {
  const dedicated = process.env.CONVICTION_SIGNING_SECRET?.trim();
  if (dedicated) return dedicated;
  const fallback = process.env.JWT_ACCESS_SECRET?.trim();
  if (fallback) return fallback;
  return 'sic-conviction-dev-secret';
}

type SignInput = {
  slug: string;
  handle: string;
  chain: string;
  tokenMint: string;
  tokenSymbol: string;
  boughtAt: string;
  costUsd: number | null;
  disclosure: ConvictionDisclosure;
};

function canonicalPayload(input: SignInput): string {
  return JSON.stringify({
    slug: input.slug,
    handle: input.handle,
    chain: input.chain,
    tokenMint: input.tokenMint,
    tokenSymbol: input.tokenSymbol,
    boughtAt: input.boughtAt,
    costUsd: input.costUsd,
    sizeMode: input.disclosure.sizeMode,
    liveStatus: input.disclosure.liveStatus,
    showPnl: input.disclosure.showPnl,
    note: input.disclosure.note,
  });
}

export function signConviction(input: SignInput): { payloadHash: string; signature: string } {
  const canonical = canonicalPayload(input);
  return {
    payloadHash: createHash('sha256').update(canonical).digest('hex'),
    signature: createHmac('sha256', signingSecret()).update(canonical).digest('hex'),
  };
}

export function fingerprintFromHash(payloadHash: string): string {
  return payloadHash.slice(0, 16);
}
