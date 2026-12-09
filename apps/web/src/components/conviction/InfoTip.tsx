'use client';

import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

import { cn } from '@sic-ai/ui';

export function InfoTip({
  text,
  label,
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const tipId = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, above: false });

  function show() {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 16);
    let left = r.left;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
    left = Math.max(8, left);
    const above = window.innerHeight - r.bottom < 112;
    setPos({
      top: above ? r.top - 8 : r.bottom + 8,
      left,
      above,
    });
    setOpen(true);
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={cn(
          'inline-flex shrink-0 rounded-sm text-sic-muted/80 outline-none transition-colors',
          'hover:text-sic-foreground focus-visible:text-sic-foreground focus-visible:ring-1 focus-visible:ring-sic-primary/40',
          className,
        )}
        aria-label={label ?? 'More info'}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={show}
        onMouseLeave={() => setOpen(false)}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          show();
        }}
      >
        <Info className="h-3 w-3" strokeWidth={1.75} aria-hidden />
      </button>
      {open
        ? createPortal(
            <span
              id={tipId}
              role="tooltip"
              className="pointer-events-none fixed z-[200] w-[min(18rem,calc(100vw-1.5rem))] rounded border border-sic-border bg-sic-surface px-2.5 py-2 text-left font-mono text-[10px] leading-snug text-sic-muted shadow-[0_16px_48px_rgba(0,0,0,0.5)]"
              style={{
                top: pos.top,
                left: pos.left,
                transform: pos.above ? 'translateY(-100%)' : undefined,
              }}
            >
              {text}
            </span>,
            document.body,
          )
        : null}
    </>
  );
}
