'use client';

import { useState } from 'react';
import { Check, Download } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { IosInstallSheet } from '@/components/pwa/IosInstallSheet';
import { usePwaInstall } from '@/components/pwa/PwaInstallProvider';

export function InstallAppSettings() {
  const { ready, installed, ios, canNativePrompt, promptInstall } = usePwaInstall();
  const [sheet, setSheet] = useState<'ios' | 'manual' | null>(null);
  const [busy, setBusy] = useState(false);

  async function onInstall() {
    setBusy(true);
    try {
      const outcome = await promptInstall();
      if (outcome === 'manual' || (outcome === 'unavailable' && ios)) {
        setSheet(ios ? 'ios' : 'manual');
        return;
      }
      if (outcome === 'unavailable') {
        setSheet('manual');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="border border-sic-border bg-sic-surface/40 px-5 py-6">
        <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">App</p>
        <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Install Specko AI</h2>
        <p className="mt-2 text-sm text-sic-muted">
          {installed
            ? 'Specko AI is installed on this device.'
            : ios
              ? 'Add the console to your home screen for quicker access.'
              : 'Install the app for a dedicated window and quicker access.'}
        </p>

        <div className="mt-5">
          {installed ? (
            <p className="inline-flex h-10 items-center gap-2 border border-sic-border bg-sic-background px-3 font-mono text-[12px] text-sic-muted">
              <Check className="h-3.5 w-3.5 text-sic-success" strokeWidth={1.75} aria-hidden />
              Installed
            </p>
          ) : (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => void onInstall()}
              className={cn(
                'sic-btn-noise inline-flex h-10 items-center gap-2 bg-sic-primary px-4 text-sm font-medium text-sic-background',
                'disabled:opacity-50',
              )}
            >
              <Download className="relative z-[1] h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
              <span className="relative z-[1]">
                {busy ? 'Opening…' : canNativePrompt ? 'Install app' : ios ? 'How to install' : 'Install app'}
              </span>
            </button>
          )}
        </div>
      </section>

      <IosInstallSheet
        open={sheet !== null}
        variant={sheet === 'ios' ? 'ios' : 'manual'}
        onClose={() => setSheet(null)}
      />
    </>
  );
}
