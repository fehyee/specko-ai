'use client';

import { GoogleOAuthProvider } from '@react-oauth/google';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

import { AuthProvider } from '@/components/auth/AuthProvider';
import { LaunchSplash } from '@/components/brand/LaunchSplash';
import { ChartWorkspaceHost } from '@/components/charts/ChartWorkspaceHost';
import { FloatingWorkspaceDock } from '@/components/layout/FloatingWorkspaceDock';
import { LegacyProductLinkGuard } from '@/components/layout/LegacyProductLinkGuard';
import { BubbleMapWorkspaceHost } from '@/components/maps/BubbleMapWorkspaceHost';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { ToastProvider } from '@/components/ui/toast';
import { googleClientId } from '@/lib/auth';
import { BubbleMapWorkspaceProvider } from '@/lib/bubblemap-workspace';
import { ChartWorkspaceProvider } from '@/lib/chart-workspace';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });
}

/** Drop leftover production PWA workers so localhost always serves live Next chunks. */
function UnregisterDevServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      void Promise.all(regs.map((reg) => reg.unregister()));
    });
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const clientId = googleClientId();
  const [queryClient] = useState(makeQueryClient);

  const tree = (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <ChartWorkspaceProvider>
              <BubbleMapWorkspaceProvider>
                <UnregisterDevServiceWorker />
                <LegacyProductLinkGuard />
                <LaunchSplash />
                {children}
                <ChartWorkspaceHost />
                <BubbleMapWorkspaceHost />
                <FloatingWorkspaceDock />
              </BubbleMapWorkspaceProvider>
            </ChartWorkspaceProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );

  if (!clientId) return tree;

  return <GoogleOAuthProvider clientId={clientId}>{tree}</GoogleOAuthProvider>;
}
