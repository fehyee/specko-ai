'use client';

import { useEffect, useState } from 'react';

import { MOVERS_CHAINS, type MoversChainId } from '@/lib/chains';

export type MoversDefaultTab = 'overview' | 'gainers' | 'losers';
export type SmartMoneySort = 'change24h' | 'valueUsd';
export type DashboardDensity = 'comfortable' | 'compact';
export type DashboardMainLayout = 'withRail' | 'singleColumn';
export type SuggestionSource = 'smart_money' | 'watchlist';

export type DashboardModules = {
  kpis: boolean;
  marketOverview: boolean;
  smartMoney: boolean;
  recentInvestigations: boolean;
  sideRail: boolean;
};

export type DashboardPrefs = {
  modules: DashboardModules;
  moversDefaultTab: MoversDefaultTab;
  moversDefaultChain: MoversChainId;
  smartMoneySort: SmartMoneySort;
  pinnedWatchlistId: string | null;
  suggestionSource: SuggestionSource;
  density: DashboardDensity;
  mainLayout: DashboardMainLayout;
};

export const DEFAULT_DASHBOARD_PREFS: DashboardPrefs = {
  modules: {
    kpis: true,
    marketOverview: true,
    smartMoney: true,
    recentInvestigations: true,
    sideRail: true,
  },
  moversDefaultTab: 'overview',
  moversDefaultChain: 'robinhood',
  smartMoneySort: 'change24h',
  pinnedWatchlistId: null,
  suggestionSource: 'smart_money',
  density: 'comfortable',
  mainLayout: 'withRail',
};

const STORAGE_KEY = 'sic.dashboard.prefs.v1';
export const DASHBOARD_PREFS_EVENT = 'sic-dashboard-prefs';

function isMoversChainId(value: unknown): value is MoversChainId {
  return typeof value === 'string' && MOVERS_CHAINS.some((c) => c.id === value);
}

function mergePrefs(raw: unknown): DashboardPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_DASHBOARD_PREFS, modules: { ...DEFAULT_DASHBOARD_PREFS.modules } };

  const input = raw as Partial<DashboardPrefs>;
  const modules = {
    ...DEFAULT_DASHBOARD_PREFS.modules,
    ...(input.modules ?? {}),
  };

  return {
    modules,
    moversDefaultTab:
      input.moversDefaultTab === 'overview' ||
      input.moversDefaultTab === 'gainers' ||
      input.moversDefaultTab === 'losers'
        ? input.moversDefaultTab
        : DEFAULT_DASHBOARD_PREFS.moversDefaultTab,
    moversDefaultChain: isMoversChainId(input.moversDefaultChain)
      ? input.moversDefaultChain
      : DEFAULT_DASHBOARD_PREFS.moversDefaultChain,
    smartMoneySort:
      input.smartMoneySort === 'valueUsd' || input.smartMoneySort === 'change24h'
        ? input.smartMoneySort
        : DEFAULT_DASHBOARD_PREFS.smartMoneySort,
    pinnedWatchlistId:
      typeof input.pinnedWatchlistId === 'string'
        ? input.pinnedWatchlistId
        : input.pinnedWatchlistId === null
          ? null
          : DEFAULT_DASHBOARD_PREFS.pinnedWatchlistId,
    suggestionSource:
      input.suggestionSource === 'watchlist' || input.suggestionSource === 'smart_money'
        ? input.suggestionSource
        : DEFAULT_DASHBOARD_PREFS.suggestionSource,
    density:
      input.density === 'compact' || input.density === 'comfortable'
        ? input.density
        : DEFAULT_DASHBOARD_PREFS.density,
    mainLayout:
      input.mainLayout === 'singleColumn' || input.mainLayout === 'withRail'
        ? input.mainLayout
        : DEFAULT_DASHBOARD_PREFS.mainLayout,
  };
}

export function loadDashboardPrefs(): DashboardPrefs {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_DASHBOARD_PREFS, modules: { ...DEFAULT_DASHBOARD_PREFS.modules } };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DASHBOARD_PREFS, modules: { ...DEFAULT_DASHBOARD_PREFS.modules } };
    return mergePrefs(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_DASHBOARD_PREFS, modules: { ...DEFAULT_DASHBOARD_PREFS.modules } };
  }
}

export function saveDashboardPrefs(prefs: DashboardPrefs) {
  if (typeof window === 'undefined') return;
  const next = mergePrefs(prefs);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(DASHBOARD_PREFS_EVENT, { detail: next }));
}

export function patchDashboardPrefs(patch: Partial<DashboardPrefs> & { modules?: Partial<DashboardModules> }) {
  const current = loadDashboardPrefs();
  const next = mergePrefs({
    ...current,
    ...patch,
    modules: { ...current.modules, ...(patch.modules ?? {}) },
  });
  saveDashboardPrefs(next);
  return next;
}

export function useDashboardPrefs() {
  const [prefs, setPrefs] = useState<DashboardPrefs>(() => ({
    ...DEFAULT_DASHBOARD_PREFS,
    modules: { ...DEFAULT_DASHBOARD_PREFS.modules },
  }));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPrefs(loadDashboardPrefs());
    setHydrated(true);

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setPrefs(loadDashboardPrefs());
    };
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<DashboardPrefs>).detail;
      setPrefs(detail ? mergePrefs(detail) : loadDashboardPrefs());
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(DASHBOARD_PREFS_EVENT, onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(DASHBOARD_PREFS_EVENT, onCustom);
    };
  }, []);

  return {
    prefs,
    hydrated,
    setPrefs: (next: DashboardPrefs) => {
      saveDashboardPrefs(next);
      setPrefs(mergePrefs(next));
    },
    patchPrefs: (patch: Partial<DashboardPrefs> & { modules?: Partial<DashboardModules> }) => {
      const next = patchDashboardPrefs(patch);
      setPrefs(next);
      return next;
    },
    resetPrefs: () => {
      saveDashboardPrefs(DEFAULT_DASHBOARD_PREFS);
      setPrefs({ ...DEFAULT_DASHBOARD_PREFS, modules: { ...DEFAULT_DASHBOARD_PREFS.modules } });
    },
  };
}
