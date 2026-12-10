'use client';

import { Suspense } from 'react';

import { AppShell } from '@/components/layout/AppShell';
import { ReportsWorkspace } from '@/components/reports/ReportsWorkspace';
import { PageLoader } from '@/components/ui/PageLoader';

function ReportsFallback() {
  return (
    <div className="flex h-[40vh] items-center justify-center">
      <PageLoader fullScreen={false} label="Loading Specko Reports" />
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppShell>
      <Suspense fallback={<ReportsFallback />}>
        <ReportsWorkspace />
      </Suspense>
    </AppShell>
  );
}
