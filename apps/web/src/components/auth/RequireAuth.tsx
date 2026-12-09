'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { PageLoader } from '@/components/ui/PageLoader';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading || user) return;
    const next = pathname?.startsWith('/app') ? pathname : '/app';
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [loading, user, router, pathname]);

  if (loading) return <PageLoader label={null} />;

  if (!user) return <PageLoader label={null} />;

  return children;
}
