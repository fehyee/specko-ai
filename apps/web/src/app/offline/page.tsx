import Link from 'next/link';

import { Logo } from '@/components/brand/Logo';
import { PageWatermark } from '@/components/brand/PageWatermark';

export const metadata = {
  title: 'Offline',
};

export default function OfflinePage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-sic-background px-6 text-center">
      <PageWatermark />
      <div className="relative z-[1] flex flex-col items-center">
        <Logo size={56} />
        <h1 className="mt-6 font-display text-2xl tracking-wide text-sic-foreground uppercase">
          Offline
        </h1>
        <p className="mt-2 max-w-sm text-sm text-sic-muted">
          App shell is cached. Reconnect to resume live investigations.
        </p>
        <Link
          href="/app"
          className="mt-8 font-mono text-xs tracking-wider text-sic-primary uppercase underline-offset-4 hover:underline"
        >
          Retry _{'>'}
        </Link>
      </div>
    </main>
  );
}
