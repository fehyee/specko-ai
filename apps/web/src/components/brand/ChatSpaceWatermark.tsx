import { SicWordmark } from '@/components/brand/Logo';

import { cn } from '@sic-ai/ui';

type Props = {
  className?: string;
  /** Slightly stronger mark for sparse / empty chat panes. */
  emphasis?: 'default' | 'strong';
};

/**
 * Centered Specko AI logo + wordmark for chat / texting panes only.
 * Parent must be `relative` (typically the message scroller).
 */
export function ChatSpaceWatermark({ className, emphasis = 'default' }: Props) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden',
        className,
      )}
      aria-hidden
    >
      <div
        className={cn(
          'flex flex-col items-center gap-3',
          emphasis === 'strong' ? 'opacity-[0.12]' : 'opacity-[0.09]',
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative watermark */}
        <img
          src="/brand/logo.png"
          alt=""
          className="h-auto w-[min(48%,200px)] max-w-[220px] select-none"
        />
        <SicWordmark className="font-display text-[11px] tracking-[0.2em] text-sic-foreground sm:text-sm sm:tracking-[0.24em]" />
      </div>
    </div>
  );
}
