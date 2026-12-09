'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { IosInstallSheet } from '@/components/pwa/IosInstallSheet';
import { usePwaInstall } from '@/components/pwa/PwaInstallProvider';

/** Brief settle time after login before the chip appears. */
const SHOW_DELAY_MS = 1800;

export function InstallAppChip() {
  const { ready, installable, dismissed, ios, canNativePrompt, promptInstall, dismissChip } =
    usePwaInstall();
  const [mounted, setMounted] = useState(false);
  const [delayDone, setDelayDone] = useState(false);
  const [sheet, setSheet] = useState<'ios' | 'manual' | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!ready || !installable || dismissed) return;
    const id = window.setTimeout(() => setDelayDone(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [ready, installable, dismissed]);

  const visible = mounted && ready && installable && !dismissed && delayDone;

  async function onInstall() {
    const outcome = await promptInstall();
    if (outcome === 'manual' || (outcome === 'unavailable' && ios)) {
      setSheet(ios ? 'ios' : 'manual');
      return;
    }
    if (outcome === 'unavailable') {
      setSheet('manual');
    }
  }

  if (!mounted) return null;

  return createPortal(
    <>
      {visible ? (
        <div
          className={cn(
            'pointer-events-none fixed inset-x-0 z-[190] flex justify-center px-4',
            // Sit above mobile bottom nav; clear of toast stack on the right
            'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6',
          )}
        >
          <div
            role="status"
            className={cn(
              'pointer-events-auto inline-flex items-center gap-1 border border-sic-border bg-sic-surface/95',
              'shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-md',
              'animate-[sic-toast-in_220ms_ease-out]',
            )}
          >
            <button
              type="button"
              onClick={() => void onInstall()}
              className={cn(
                'inline-flex h-9 items-center gap-2 px-3 text-sm text-sic-foreground',
                'transition-colors hover:bg-sic-surface-elevated focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-sic-primary/50',
              )}
            >
              <Download className="h-3.5 w-3.5 text-sic-primary" strokeWidth={1.75} aria-hidden />
              Install app
              {!canNativePrompt && ios ? (
                <span className="hidden font-mono text-[10px] tracking-wider text-sic-muted uppercase sm:inline">
                  · iOS
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={dismissChip}
              aria-label="Dismiss install prompt"
              className="flex h-9 w-9 items-center justify-center border-l border-sic-border text-sic-muted transition-colors hover:text-sic-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      ) : null}

      <IosInstallSheet
        open={sheet !== null}
        variant={sheet === 'ios' ? 'ios' : 'manual'}
        onClose={() => setSheet(null)}
      />
    </>,
    document.body,
  );
}
