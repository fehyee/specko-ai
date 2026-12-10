'use client';

import { Suspense } from 'react';

import { cn } from '@sic-ai/ui';

import { SessionCooldownOverlay } from '@/components/auth/SessionCooldownOverlay';
import { UpgradeProProvider } from '@/components/billing/LaunchProModal';
import { PageWatermark } from '@/components/brand/PageWatermark';
import { ConsoleTopBar } from '@/components/layout/ConsoleTopBar';
import { LiveActivityTicker } from '@/components/layout/LiveActivityTicker';
import { SidebarProvider } from '@/components/layout/SidebarContext';
import { MobileNav, Sidebar } from '@/components/layout/shell-nav';
import { ProductTour } from '@/components/tour/ProductTour';

export function AppShell({
  children,
  showLiveTicker = false,
  variant = 'page',
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Dashboard-style live activity strip under the top bar */
  showLiveTicker?: boolean;
  /** `workspace` fills the viewport for multi-pane tools (Investigate). */
  variant?: 'page' | 'workspace';
}) {
  const workspace = variant === 'workspace';

  return (
    <UpgradeProProvider>
      <SidebarProvider>
      <div className="sic-atmosphere flex h-dvh overflow-hidden bg-sic-background text-sic-foreground">
        <Suspense fallback={null}>
          <Sidebar />
        </Suspense>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ConsoleTopBar />
          {showLiveTicker ? <LiveActivityTicker /> : null}
          <main
            className={cn(
              'relative min-h-0 flex-1',
              workspace ? 'overflow-hidden' : 'overflow-x-hidden overflow-y-auto',
            )}
          >
            {/* Page mark stays on desks; chat workspaces use ChatSpaceWatermark in the pane only. */}
            {!workspace ? <PageWatermark /> : null}
            {!workspace ? (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 z-0 opacity-50 [background-image:radial-gradient(circle_at_1px_1px,var(--sic-grid)_1px,transparent_0)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_72%)]"
              />
            ) : null}
            <div
              className={cn(
                'relative z-[1]',
                workspace
                  ? 'flex h-full min-h-0 flex-col'
                  : 'mx-auto w-full min-w-0 max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8',
              )}
            >
              {children}
            </div>
          </main>
          <Suspense fallback={null}>
            <MobileNav />
          </Suspense>
        </div>
        <ProductTour />
        <SessionCooldownOverlay />
      </div>
      </SidebarProvider>
    </UpgradeProProvider>
  );
}
