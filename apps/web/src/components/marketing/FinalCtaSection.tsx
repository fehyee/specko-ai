'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@sic-ai/ui';

import { LaunchProModal } from '@/components/billing/LaunchProModal';
import { Logo } from '@/components/brand/Logo';
import { XIcon } from '@/components/icons/XIcon';
import { WaitlistForm } from '@/components/marketing/WaitlistForm';

/** Public homepage stays on the waitlist. Flip off to show Launch Specko Free Trial and Launch Pro. */
const WAITLIST_CTA = false;

const X_URL = 'https://x.com/SIC_HQ';

export function FinalCtaSection() {
  const [proOpen, setProOpen] = useState(false);

  return (
    <section
      id="pricing"
      className="relative z-10 border-sic-border/80"
      aria-labelledby="final-cta-heading"
    >
      <div className="mx-auto w-full max-w-[1400px] px-2 py-6 sm:px-3 lg:px-4 lg:py-8">
        <div className="relative overflow-hidden border border-sic-border bg-sic-surface">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_0%_50%,rgba(189,255,0,0.10),transparent_55%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_70%_at_100%_80%,rgba(52,211,153,0.06),transparent_50%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-sic-primary/50 via-sic-border to-sic-success/40"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative chain mark */}
          <img
            src="/brand/chain-link.gif"
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 z-0 h-full w-full max-w-none select-none object-cover opacity-30 lg:inset-auto lg:right-0 lg:top-1/2 lg:bottom-auto lg:h-[210%] lg:w-auto lg:translate-x-[8%] lg:-translate-y-1/2 lg:object-contain lg:opacity-20"
          />

          <div className="relative z-10 flex flex-col gap-6 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between lg:gap-10 lg:p-8">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              {/* <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-sic-border bg-sic-background/80">
                <Logo size={22} />
              </div> */}
              <div className="min-w-0">
                <h2
                  id="final-cta-heading"
                  className="font-display text-xl leading-tight tracking-wide text-sic-foreground sm:text-2xl"
                >
                  Stop Searchin, Just Ask Specko
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-sic-muted">
                  Onchain intelligence and automated execution — investigate wallets and tokens, then
                  trade with autonomous strategies.
                </p>
                <a
                  href={X_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="group mt-4 inline-flex items-center gap-2.5 text-sic-primary transition-colors hover:text-sic-foreground"
                  aria-label="Follow SIC on X"
                >
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center border border-sic-primary/50 bg-sic-primary-muted text-sic-primary shadow-[0_0_18px_rgba(189,255,0,0.35)] transition-[box-shadow,border-color] group-hover:border-sic-primary group-hover:shadow-[0_0_28px_rgba(189,255,0,0.55)]"
                  >
                    <XIcon className="h-4 w-4 drop-shadow-[0_0_8px_rgba(189,255,0,0.95)]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                      Follow on X
                    </span>
                    <span className="font-mono text-sm tracking-wide text-sic-primary group-hover:text-sic-foreground">
                      @SIC_HQ
                    </span>
                  </span>
                </a>
              </div>
            </div>

            {WAITLIST_CTA ? (
              <div id="waitlist" className="flex w-full shrink-0 flex-col gap-2 lg:max-w-md">
                <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                  Specko — join the waitlist
                </p>
                <WaitlistForm source="landing" />
              </div>
            ) : (
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                <Link href="/app" className="w-full sm:w-auto">
                  <Button type="button" variant="primary" size="md" className="w-full rounded-md sm:w-auto">
                    Launch Specko Free Trial
                    <ArrowRight className="h-4 w-4" aria-hidden strokeWidth={2} />
                  </Button>
                </Link>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="w-full rounded-md sm:w-auto"
                  onClick={() => setProOpen(true)}
                >
                  Launch Pro
                </Button>
              </div>
            )}
          </div>
        </div>

        <p className="mt-6 text-center font-mono text-[10px] tracking-[0.18em] text-sic-muted/70 uppercase">
          SPECKO AI · LONG TAIL
        </p>
      </div>

      <LaunchProModal open={proOpen} onClose={() => setProOpen(false)} />
    </section>
  );
}
