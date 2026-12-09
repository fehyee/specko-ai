'use client';

import { cn } from '@sic-ai/ui';

/** Intrinsic size of /loading.gif — keep aspect so it never squashes. */
const GIF_W = 400;
const GIF_H = 225;

type PageLoaderProps = {
  /** Omit or pass empty string for a silent splash (gif only). */
  label?: string | null;
  className?: string;
  /** Full viewport black overlay vs inline mark */
  fullScreen?: boolean;
  /** Display height in pixels; width follows the gif aspect ratio */
  size?: number;
};

export function LoadingGif({
  height,
  className,
}: {
  height: number;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- animated gif; next/image freezes loops
    <img
      src="/loading.gif"
      alt=""
      width={GIF_W}
      height={GIF_H}
      decoding="async"
      aria-hidden
      className={cn('pointer-events-none select-none object-contain', className)}
      style={{
        height,
        width: 'auto',
        maxWidth: 'min(92vw, 420px)',
      }}
    />
  );
}

/** Pitch-black launch / route splash — centered gif, no copy. */
export function SplashScreen({
  size = 140,
  className,
  zClassName = 'z-[9999]',
}: {
  size?: number;
  className?: string;
  zClassName?: string;
}) {
  return (
    <div
      className={cn(
        'fixed inset-0 flex items-center justify-center bg-black',
        zClassName,
        className,
      )}
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <LoadingGif height={size} />
    </div>
  );
}

export function PageLoader({
  label = 'Loading',
  className,
  fullScreen = true,
  size,
}: PageLoaderProps) {
  const gifHeight = Math.max(size ?? (fullScreen ? 120 : 72), 28);
  const showLabel = Boolean(label && label.trim());

  if (fullScreen && !showLabel) {
    return <SplashScreen size={gifHeight} className={className} zClassName="z-[200]" />;
  }

  const body = (
    <div
      className={cn('flex flex-col items-center gap-3', className)}
      role="status"
      aria-live="polite"
      aria-label={showLabel ? label! : 'Loading'}
    >
      <LoadingGif height={gifHeight} />
      {showLabel ? (
        <p
          className={cn(
            'font-mono text-[10px] tracking-[0.22em] uppercase',
            fullScreen ? 'text-white/55' : 'text-sic-muted',
          )}
        >
          {label}
        </p>
      ) : null}
    </div>
  );

  if (!fullScreen) return body;

  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black">
      <div className="px-6">{body}</div>
    </div>
  );
}
