'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { PageLoader } from '@/components/ui/PageLoader';

function WalletsRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('mode', 'wallets');
    router.replace(`/app/social?${params.toString()}`);
  }, [router, searchParams]);

  return (
    <div className="flex min-h-[30vh] items-center justify-center">
      <PageLoader fullScreen={false} label="Opening wallets" />
    </div>
  );
}

export default function WalletsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[30vh] items-center justify-center">
          <PageLoader fullScreen={false} label="Opening wallets" />
        </div>
      }
    >
      <WalletsRedirect />
    </Suspense>
  );
}
