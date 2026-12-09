import { Suspense } from 'react';

import { AskInvestigateSwitch } from '@/components/ask/AskInvestigateSwitch';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/PageLoader';

export default function AskPage() {
  return (
    <AppShell variant="workspace">
      <Suspense fallback={<PageLoader label="Loading Ask Specko…" />}>
        <AskInvestigateSwitch />
      </Suspense>
    </AppShell>
  );
}
