'use client';

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Share, X } from 'lucide-react';

import { Button, cn } from '@sic-ai/ui';

export function IosInstallSheet({
  open,
  onClose,
  variant = 'ios',
}: {
  open: boolean;
  onClose: () => void;
  variant?: 'ios' | 'manual';
}) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const isIos = variant === 'ios';

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center p-4 sm:items-center" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-sic-background/80 backdrop-blur-sm"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-sm border border-sic-border bg-sic-surface p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center text-sic-muted transition-colors hover:text-sic-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>

        <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">Install</p>
        <h2 id={titleId} className="mt-2 pr-8 font-display text-lg tracking-wide text-sic-foreground">
          Add Specko AI to your home screen
        </h2>

        {isIos ? (
          <ol className="mt-4 space-y-3 text-sm leading-relaxed text-sic-muted">
            <li className="flex gap-3">
              <span className="font-mono text-[10px] text-sic-primary">1</span>
              <span className="inline-flex flex-wrap items-center gap-1.5">
                Tap
                <span
                  className={cn(
                    'inline-flex items-center gap-1 border border-sic-border bg-sic-background px-1.5 py-0.5',
                    'font-mono text-[11px] text-sic-foreground',
                  )}
                >
                  <Share className="h-3 w-3" strokeWidth={1.75} aria-hidden />
                  Share
                </span>
                in Safari
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-[10px] text-sic-primary">2</span>
              <span>
                Choose <span className="text-sic-foreground">Add to Home Screen</span>
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-[10px] text-sic-primary">3</span>
              <span>
                Tap <span className="text-sic-foreground">Add</span>
              </span>
            </li>
          </ol>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-sic-muted">
            Open your browser menu and choose <span className="text-sic-foreground">Install app</span>{' '}
            or <span className="text-sic-foreground">Add to Home Screen</span>.
          </p>
        )}

        <div className="mt-5 flex justify-end">
          <Button type="button" variant="secondary" size="sm" className="rounded-md" onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
