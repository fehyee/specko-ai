'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';

import { ChartWindow } from '@/components/charts/ChartWindow';
import { useChartWorkspace } from '@/lib/chart-workspace';

export function ChartWorkspaceHost() {
  const { sessions } = useChartWorkspace();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const open = sessions.filter((s) => s.status === 'open');

  return createPortal(
    <>
      {open.map((session) => (
        <ChartWindow key={session.id} session={session} />
      ))}
    </>,
    document.body,
  );
}
