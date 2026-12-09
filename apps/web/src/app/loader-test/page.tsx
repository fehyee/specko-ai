'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Button, cn } from '@sic-ai/ui';

import { PageLoader } from '@/components/ui/PageLoader';

const SIZES = [28, 72, 96, 120, 160] as const;

export default function LoaderTestPage() {
  const [mode, setMode] = useState<'fullscreen' | 'inline'>('fullscreen');
  const [size, setSize] = useState<(typeof SIZES)[number]>(120);
  const [show, setShow] = useState(true);

  return (
    <main className="sic-atmosphere relative min-h-dvh bg-sic-background text-sic-foreground">
      <div className="mx-auto max-w-lg space-y-6 px-6 py-10">
        <div>
          <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Dev</p>
          <h1 className="font-display text-2xl tracking-wide">Loader test</h1>
          <p className="mt-2 text-sm text-sic-muted">
            Preview the loading gif aspect ratio and the full-page black overlay.
          </p>
        </div>

        <div className="space-y-3 border border-sic-border bg-sic-surface/40 p-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={mode === 'fullscreen' ? 'primary' : 'secondary'}
              onClick={() => {
                setMode('fullscreen');
                setShow(true);
              }}
            >
              Full screen
            </Button>
            <Button
              type="button"
              variant={mode === 'inline' ? 'primary' : 'secondary'}
              onClick={() => {
                setMode('inline');
                setShow(true);
              }}
            >
              Inline
            </Button>
            <Button type="button" variant="secondary" onClick={() => setShow((v) => !v)}>
              {show ? 'Hide' : 'Show'}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            {SIZES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setSize(value)}
                className={cn(
                  'border px-3 py-1.5 font-mono text-[11px]',
                  size === value
                    ? 'border-sic-primary bg-sic-primary/15 text-sic-primary'
                    : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                )}
              >
                {value}px
              </button>
            ))}
          </div>

          <Link href="/app" className="inline-block font-mono text-[11px] text-sic-primary hover:underline">
            ← Back to app
          </Link>
        </div>

        {mode === 'inline' && show ? (
          <div className="flex min-h-[240px] items-center justify-center border border-dashed border-sic-border bg-sic-surface/20">
            <PageLoader fullScreen={false} label="Inline loader" size={size} />
          </div>
        ) : null}

        <p className="font-mono text-[10px] text-sic-muted">
          Route: <span className="text-sic-foreground">/loader-test</span>
        </p>
      </div>

      {mode === 'fullscreen' && show ? (
        <PageLoader label="Full-screen loader" size={size} />
      ) : null}
    </main>
  );
}
