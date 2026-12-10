import Link from 'next/link';

import { PageWatermark } from '@/components/brand/PageWatermark';
import { Logo } from '@/components/brand/Logo';

export default function ConvictionNotFound() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-sic-background px-6 text-center">
      <PageWatermark />
      <div className="relative z-[1] flex flex-col items-center">
        <Logo size={48} />
        <p className="mt-6 font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Conviction Call-out
        </p>
        <h1 className="mt-2 font-display text-2xl tracking-wide text-sic-foreground">
          Not found
        </h1>
        <p className="mt-2 max-w-sm text-sm text-sic-muted">
          This call-out was revoked or the link is wrong. Wallets stay private either way.
        </p>
        <Link
          href="/"
          className="mt-8 font-mono text-xs tracking-wider text-sic-primary uppercase underline-offset-4 hover:underline"
        >
          Back to Specko
        </Link>
      </div>
    </main>
  );
}
