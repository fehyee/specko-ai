'use client';

import { cn } from '@sic-ai/ui';

type PageLoaderProps = {
  /** Omit or pass empty string for a silent splash (spinner only). */
  label?: string | null;
  className?: string;
  /** Full viewport black overlay vs inline mark */
  fullScreen?: boolean;
  /** Display size in pixels (spinner diameter) */
  size?: number;
};

/** Specko mint spinner — replaces the old SIC interlocking-rings gif. */
export function LoadingGif({
  height,
  className,
}: {
  height: number;
  className?: string;
}) {
  const size = Math.max(height, 16);
  return (
    <span
      className={cn(
        'pointer-events-none inline-block shrink-0 rounded-full border-[2.5px] border-sic-primary/25 border-t-sic-primary animate-spin',
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

/** Pitch-black launch / route splash — centered spinner, no copy. */
export function SplashScreen({
  size = 40,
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
  const spinnerSize = Math.max(size ?? (fullScreen ? 40 : 28), 16);
  const showLabel = Boolean(label && label.trim());

  if (fullScreen && !showLabel) {
    return <SplashScreen size={spinnerSize} className={className} zClassName="z-[200]" />;
  }

  const body = (
    <div
      className={cn('flex flex-col items-center gap-3', className)}
      role="status"
      aria-live="polite"
      aria-label={showLabel ? label! : 'Loading'}
    >
      <LoadingGif height={spinnerSize} />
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
