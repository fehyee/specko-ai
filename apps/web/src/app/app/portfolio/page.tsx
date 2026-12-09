import { Suspense } from 'react';

import { AppShell } from '@/components/layout/AppShell';
import { PortfolioSwitch } from '@/components/portfolio/PortfolioSwitch';
import { PageLoader } from '@/components/ui/PageLoader';

export default function PortfolioPage() {
  return (
    <AppShell variant="workspace">
      <Suspense fallback={<PageLoader label="Loading portfolio…" />}>
        <PortfolioSwitch />
      </Suspense>
    </AppShell>
  );
}
