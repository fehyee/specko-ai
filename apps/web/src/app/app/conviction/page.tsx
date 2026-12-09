'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { PageLoader } from '@/components/ui/PageLoader';

export default function ConvictionPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/app/portfolio?mode=conviction');
  }, [router]);

  return <PageLoader label="Opening portfolio…" />;
}
