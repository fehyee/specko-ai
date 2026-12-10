import { Suspense } from 'react';

import { ConvictionWorkspace } from '@/components/conviction/ConvictionWorkspace';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/PageLoader';

export default function ConvictionPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader label="Loading Conviction Call-out…" />}>
        <ConvictionWorkspace />
      </Suspense>
    </AppShell>
  );
}
