'use client';

import { Info } from 'lucide-react';

import { cn } from '@sic-ai/ui';

export const SIC_COMPOSER_DISCLAIMER =
  'Evidence before narrative. Specko explains findings — it doesn’t invent facts. Investigative assistance only, not financial advice; answers may be incomplete or wrong. Verify on-chain evidence before acting.';

const SHORT =
  'Investigative assistance only — not financial advice.';

export function SicComposerDisclaimer({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 font-mono text-[10px] leading-relaxed text-sic-muted/90',
        className,
      )}
    >
      <span className="min-w-0 flex-1">{SHORT}</span>
      <span className="relative inline-flex shrink-0 pt-px">
        <button
          type="button"
          className="peer rounded-sm text-sic-muted/80 outline-none transition-colors hover:text-sic-foreground focus-visible:text-sic-foreground focus-visible:ring-1 focus-visible:ring-sic-primary/40"
          aria-label="Disclaimer details"
        >
          <Info className="h-3 w-3" strokeWidth={1.75} aria-hidden />
        </button>
        <span
          role="tooltip"
          className={cn(
            'pointer-events-none absolute bottom-full right-0 z-30 mb-1.5 w-[min(18rem,calc(100vw-2rem))] rounded border border-sic-border bg-sic-surface px-2.5 py-2 text-left font-mono text-[10px] leading-snug text-sic-muted shadow-lg',
            'invisible opacity-0 transition-opacity duration-100',
            'peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100',
          )}
        >
          {SIC_COMPOSER_DISCLAIMER}
        </span>
      </span>
    </p>
  );
}
