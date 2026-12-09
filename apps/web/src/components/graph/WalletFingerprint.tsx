'use client';

import { useState } from 'react';

import { cn } from '@sic-ai/ui';

import { diceBearWalletAvatarUrl } from '@/lib/dicebear-wallet';

const PALETTES = [
  ['#12151a', '#bdff00', '#3f4a3a'],
  ['#0e1418', '#9ad44a', '#2c3d48'],
  ['#14120e', '#e4d36a', '#4a4030'],
  ['#101418', '#6ee7b7', '#2a3f3a'],
  ['#16141c', '#c4b5fd', '#3a3550'],
  ['#121616', '#67e8f9', '#1f3a40'],
  ['#181410', '#fb923c', '#4a3224'],
  ['#10161a', '#86efac', '#24382c'],
] as const;

function hashAddress(address: string) {
  const s = address.trim().toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type Props = {
  address: string;
  kind?: 'wallet' | 'token';
  size?: number;
  className?: string;
};

/** Wallet and token portraits from DiceBear, seeded by address. */
export function WalletFingerprint({ address, kind = 'wallet', size = 28, className }: Props) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    const radius = kind === 'token' ? Math.round(size * 0.16) : Math.round(size * 0.28);
    const seed = `${kind}:${address}`;
    return (
      // eslint-disable-next-line @next/next/no-img-element -- DiceBear SVG CDN; avoid next/image remote config
      <img
        src={diceBearWalletAvatarUrl(seed, Math.max(size * 2, 64))}
        alt=""
        width={size}
        height={size}
        className={cn('shrink-0 border border-sic-border/60 bg-sic-background object-cover', className)}
        style={{ width: size, height: size, borderRadius: radius }}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return <GeometricFingerprint address={address} kind={kind} size={size} className={className} />;
}

function GeometricFingerprint({ address, kind = 'wallet', size = 28, className }: Props) {
  const seed = hashAddress(address || 'sic');
  const rand = mulberry32(seed);
  const palette: readonly [string, string, string] =
    PALETTES[seed % PALETTES.length] ?? ['#12151a', '#bdff00', '#3f4a3a'];
  const [bg, ink, shade] = palette;
  const eyeY = 11 + Math.floor(rand() * 3);
  const eyeGap = 5 + Math.floor(rand() * 3);
  const eyeW = 3 + Math.floor(rand() * 2);
  const eyeH = 3 + Math.floor(rand() * 2);
  const mouthY = 20 + Math.floor(rand() * 3);
  const mouthW = 8 + Math.floor(rand() * 6);
  const mouthStyle = Math.floor(rand() * 3);
  const mark = Math.floor(rand() * 4);
  const id = `fp-${seed.toString(16)}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={cn('shrink-0', className)}
      aria-hidden
    >
      <defs>
        <clipPath id={`${id}-clip`}>
          {kind === 'token' ? (
            <rect x="1" y="1" width="30" height="30" rx="3" />
          ) : (
            <rect x="1" y="1" width="30" height="30" rx="8" />
          )}
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
        <rect width="32" height="32" fill={bg} />
        <rect x="0" y="0" width="32" height="10" fill={shade} opacity="0.55" />
        {mark === 0 ? (
          <polygon points="16,3 29,16 16,29 3,16" fill={shade} opacity="0.35" />
        ) : mark === 1 ? (
          <circle cx="24" cy="8" r="9" fill={shade} opacity="0.4" />
        ) : mark === 2 ? (
          <rect x="-4" y="18" width="40" height="18" fill={shade} opacity="0.35" />
        ) : (
          <rect x="18" y="-2" width="16" height="36" fill={shade} opacity="0.3" />
        )}
        <rect x={16 - eyeGap - eyeW} y={eyeY} width={eyeW} height={eyeH} fill={ink} />
        <rect x={16 + eyeGap} y={eyeY} width={eyeW} height={eyeH} fill={ink} />
        {mouthStyle === 0 ? (
          <rect x={(32 - mouthW) / 2} y={mouthY} width={mouthW} height="2" fill={ink} />
        ) : mouthStyle === 1 ? (
          <path
            d={`M${(32 - mouthW) / 2} ${mouthY} Q16 ${mouthY + 4} ${(32 + mouthW) / 2} ${mouthY}`}
            fill="none"
            stroke={ink}
            strokeWidth="1.6"
          />
        ) : (
          <rect x={(32 - 4) / 2} y={mouthY - 1} width="4" height="4" fill={ink} />
        )}
      </g>
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx={kind === 'token' ? 3 : 8}
        fill="none"
        stroke={ink}
        strokeOpacity="0.45"
        strokeWidth="1"
      />
    </svg>
  );
}
