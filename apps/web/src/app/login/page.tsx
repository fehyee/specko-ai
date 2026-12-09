'use client';

import { Suspense } from 'react';

import { AuthForm } from '@/components/auth/AuthForm';
import { PageLoader } from '@/components/ui/PageLoader';

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading console" />}>
      <AuthForm mode="login" />
    </Suspense>
  );
}
