'use client';

import { Suspense } from 'react';

import { InvestigateWorkspace } from '@/components/investigate/InvestigateWorkspace';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/PageLoader';

function WorkspaceFallback() {
  return (
    <div className="flex h-full items-center justify-center">
      <PageLoader fullScreen={false} label="Loading Specko Investigate" />
    </div>
  );
}

export default function InvestigationsPage() {
  return (
    <AppShell variant="workspace">
      <Suspense fallback={<WorkspaceFallback />}>
        <InvestigateWorkspace />
      </Suspense>
    </AppShell>
  );
}
