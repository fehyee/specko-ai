'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { PageLoader } from '@/components/ui/PageLoader';

function TradeRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (params.get('mode') !== 'swap') params.delete('mode');
    const qs = params.toString();
    router.replace(qs ? `/app/portfolio?${qs}` : '/app/portfolio');
  }, [router, searchParams]);

  return <PageLoader label="Opening portfolio…" />;
}

export default function TradePage() {
  return (
    <Suspense fallback={<PageLoader label="Opening portfolio…" />}>
      <TradeRedirect />
    </Suspense>
  );
}
