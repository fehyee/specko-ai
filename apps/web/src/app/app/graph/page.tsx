import { Suspense } from 'react';

import { GraphWorkspace } from '@/components/graph/GraphWorkspace';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/PageLoader';

export default function GraphPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader label="Loading Graph…" />}>
        <GraphWorkspace />
      </Suspense>
    </AppShell>
  );
}
