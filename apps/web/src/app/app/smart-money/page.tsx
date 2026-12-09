'use client';

import { SmartMoneyDesk } from '@/components/smart-money/SmartMoneyDesk';
import { AppShell } from '@/components/layout/AppShell';

export default function SmartMoneyPage() {
  return (
    <AppShell>
      <SmartMoneyDesk />
    </AppShell>
  );
}
