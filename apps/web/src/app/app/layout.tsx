'use client';

import type { ReactNode } from 'react';

import { RequireAuth } from '@/components/auth/RequireAuth';
import { InstallAppChip } from '@/components/pwa/InstallAppChip';
import { PwaInstallProvider } from '@/components/pwa/PwaInstallProvider';

export default function AppSectionLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <PwaInstallProvider>
        {children}
        <InstallAppChip />
      </PwaInstallProvider>
    </RequireAuth>
  );
}
