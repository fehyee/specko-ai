'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { SplashScreen } from '@/components/ui/PageLoader';

const MIN_MS = 900;

/**
 * First-paint splash: pitch black + centered Specko spinner, no copy.
 * Holds until auth has resolved and a short minimum time has elapsed.
 */
export function LaunchSplash() {
  const pathname = usePathname();
  const { loading } = useAuth();
  const recording = pathname.startsWith('/video');
  const [minDone, setMinDone] = useState(false);
  const [hide, setHide] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setMinDone(true), MIN_MS);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (loading || !minDone) return;
    const id = window.setTimeout(() => setHide(true), 120);
    return () => window.clearTimeout(id);
  }, [loading, minDone]);

  if (recording || hide) return null;

  return <SplashScreen />;
}
