'use client';

import { cn } from '@sic-ai/ui';

import { useUpgradePro } from '@/components/billing/LaunchProModal';

export function UpgradeNodesHint({
  className,
  suffix = 'to unlock more active nodes',
}: {
  className?: string;
  /** Text after the Upgrade control. */
  suffix?: string;
}) {
  const { openUpgrade } = useUpgradePro();

  return (
    <p
      className={cn(
        'font-mono text-[10px] tracking-wide text-sic-primary/65',
        className,
      )}
    >
      <button
        type="button"
        onClick={openUpgrade}
        className={cn(
          'text-sic-primary underline decoration-sic-primary/35 underline-offset-2',
          'drop-shadow-[0_0_8px_rgba(189,255,0,0.45)] transition-colors',
          'hover:text-sic-primary hover:decoration-sic-primary/70',
        )}
      >
        Upgrade
      </button>{' '}
      {suffix}
    </p>
  );
}
