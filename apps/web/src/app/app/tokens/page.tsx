'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { PageLoader } from '@/components/ui/PageLoader';

export default function TokensPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/app/social?mode=screener');
  }, [router]);

  return (
    <div className="flex min-h-[30vh] items-center justify-center">
      <PageLoader fullScreen={false} label="Opening screener" />
    </div>
  );
}
