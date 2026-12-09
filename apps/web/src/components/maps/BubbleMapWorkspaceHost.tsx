'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';

import { BubbleMapWindow } from '@/components/maps/BubbleMapWindow';
import { useBubbleMapWorkspace } from '@/lib/bubblemap-workspace';

export function BubbleMapWorkspaceHost() {
  const { sessions } = useBubbleMapWorkspace();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const open = sessions.filter((s) => s.status === 'open');

  return createPortal(
    <>
      {open.map((session) => (
        <BubbleMapWindow key={session.id} session={session} />
      ))}
    </>,
    document.body,
  );
}
