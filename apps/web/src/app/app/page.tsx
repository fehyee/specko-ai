'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, Settings2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { DashboardAskPrompt } from '@/components/dashboard/DashboardAskPrompt';
import { DashboardKpis } from '@/components/dashboard/DashboardKpis';
import { DashboardLayoutSheet } from '@/components/dashboard/DashboardLayoutSheet';
import { DashboardSideRail } from '@/components/dashboard/DashboardSideRail';
import { MarketOverviewPanel } from '@/components/dashboard/MarketOverviewPanel';
import { RecentInvestigationsPanel } from '@/components/dashboard/RecentInvestigationsPanel';
import { AppShell } from '@/components/layout/AppShell';
import { SmartMoneyDesk } from '@/components/smart-money/SmartMoneyDesk';
import { useDashboardPrefs } from '@/lib/dashboard-prefs';

function greetingName(user: { username?: string | null; email: string } | null) {
  if (!user) return 'Investigator';
  if (user.username?.trim()) return user.username.trim();
  return user.email.split('@')[0] || 'Investigator';
}

export default function DashboardPage() {
  const { user } = useAuth();
  const name = greetingName(user);
  const { prefs } = useDashboardPrefs();
  const [layoutOpen, setLayoutOpen] = useState(false);

  const compact = prefs.density === 'compact';
  const showRail = prefs.modules.sideRail && prefs.mainLayout === 'withRail';
  const showMarket = prefs.modules.marketOverview;

  return (
    <AppShell showLiveTicker>
      <div className={cn(compact ? 'space-y-4' : 'space-y-6', 'min-w-0')}>
        <section
          data-tour="welcome"
          className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="min-w-0">
            <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">Dashboard</p>
            <h1 className="mt-2 font-display text-2xl tracking-wide text-sic-foreground sm:text-3xl">
              Welcome, {name}
            </h1>
            <p className="mt-1.5 text-sm text-sic-muted">Here&apos;s what&apos;s happening in the market today.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-tour="customize"
              onClick={() => setLayoutOpen(true)}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 border border-sic-border bg-sic-surface/50 px-3 text-sm text-sic-foreground',
                'transition-colors hover:border-sic-border-strong hover:bg-sic-surface',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
              )}
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={1.7} />
              Customize Dashboard
            </button>
            <Link
              href="/app/investigations"
              data-tour="new-research"
              className={cn(
                'sic-btn-noise inline-flex h-9 items-center gap-1.5 bg-sic-primary px-3 text-sm font-medium text-sic-background',
                'transition-colors hover:bg-sic-primary/90',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
              )}
            >
              <span className="relative z-[1] inline-flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                New Research
              </span>
            </Link>
          </div>
        </section>

        <DashboardAskPrompt />

        {prefs.modules.kpis ? <DashboardKpis /> : null}
        {prefs.modules.smartMoney ? <SmartMoneyDesk /> : null}

        <div
          className={cn(
            'grid min-w-0 gap-4',
            showRail ? 'xl:grid-cols-[minmax(0,1fr)_320px]' : '',
            compact && 'gap-3',
          )}
        >
          <div className={cn(compact ? 'space-y-3' : 'space-y-4', 'min-w-0')}>
            {showMarket ? (
              <MarketOverviewPanel
                key={`${prefs.moversDefaultTab}-${prefs.moversDefaultChain}`}
                defaultTab={prefs.moversDefaultTab}
                defaultChain={prefs.moversDefaultChain}
                compact={compact}
              />
            ) : null}
            {prefs.modules.recentInvestigations ? <RecentInvestigationsPanel /> : null}
            {prefs.modules.sideRail && prefs.mainLayout === 'singleColumn' ? (
              <DashboardSideRail
                pinnedWatchlistId={prefs.pinnedWatchlistId}
                suggestionSource={prefs.suggestionSource}
                compact={compact}
              />
            ) : null}
          </div>
          {showRail ? (
            <DashboardSideRail
              pinnedWatchlistId={prefs.pinnedWatchlistId}
              suggestionSource={prefs.suggestionSource}
              compact={compact}
            />
          ) : null}
        </div>
      </div>

      <DashboardLayoutSheet open={layoutOpen} onClose={() => setLayoutOpen(false)} />
    </AppShell>
  );
}
