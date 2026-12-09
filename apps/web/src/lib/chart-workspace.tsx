'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ChartTokenRef = {
  chain: string;
  address: string;
  symbol?: string | null;
};

export type ChartSession = {
  id: string;
  chain: string;
  address: string;
  symbol: string;
  status: 'open' | 'minimized';
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  rangeDays: number;
};

type ChartWorkspaceApi = {
  sessions: ChartSession[];
  openChart: (token: ChartTokenRef, opts?: { focus?: boolean }) => string;
  focusChart: (id: string) => void;
  minimizeChart: (id: string) => void;
  restoreChart: (id: string) => void;
  closeChart: (id: string) => void;
  moveChart: (id: string, pos: { x: number; y: number }) => void;
  resizeChart: (id: string, size: { w: number; h: number }) => void;
  setRangeDays: (id: string, days: number) => void;
};

const STORAGE_KEY = 'sic.chart.workspace.v1';
const EVENT = 'sic-chart-workspace';

const DEFAULT_W = 720;
const DEFAULT_H = 480;

function chartId(chain: string, address: string) {
  return `${chain.trim().toLowerCase()}:${address.trim().toLowerCase()}`;
}

function displaySymbol(token: ChartTokenRef) {
  return (token.symbol?.trim() || `${token.address.slice(0, 6)}…`).toUpperCase();
}

function cascadeOffset(index: number) {
  return (index % 6) * 28;
}

function loadSessions(): ChartSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChartSession[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s) =>
        s &&
        typeof s.id === 'string' &&
        typeof s.chain === 'string' &&
        typeof s.address === 'string',
    );
  } catch {
    return [];
  }
}

function persist(sessions: ChartSession[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: sessions }));
}

const ChartWorkspaceContext = createContext<ChartWorkspaceApi | null>(null);

export function ChartWorkspaceProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<ChartSession[]>([]);

  useEffect(() => {
    setSessions(loadSessions());
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<ChartSession[]>).detail;
      if (Array.isArray(detail)) setSessions(detail);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setSessions(loadSessions());
    };
    window.addEventListener(EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const commit = useCallback((updater: (prev: ChartSession[]) => ChartSession[]) => {
    setSessions((prev) => {
      const next = updater(prev);
      persist(next);
      return next;
    });
  }, []);

  const openChart = useCallback(
    (token: ChartTokenRef, opts?: { focus?: boolean }) => {
      const id = chartId(token.chain, token.address);
      const focus = opts?.focus !== false;
      commit((prev) => {
        const existing = prev.find((s) => s.id === id);
        const maxZ = prev.reduce((m, s) => Math.max(m, s.zIndex), 10);
        if (existing) {
          return prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  symbol: displaySymbol(token) || s.symbol,
                  status: focus ? ('open' as const) : s.status,
                  zIndex: focus ? maxZ + 1 : s.zIndex,
                }
              : s,
          );
        }
        const offset = cascadeOffset(prev.length);
        const next: ChartSession = {
          id,
          chain: token.chain.trim().toLowerCase(),
          address: token.address.trim(),
          symbol: displaySymbol(token),
          status: 'open',
          x: 72 + offset,
          y: 72 + offset,
          w: DEFAULT_W,
          h: DEFAULT_H,
          zIndex: maxZ + 1,
          rangeDays: 7,
        };
        return [...prev, next];
      });
      return id;
    },
    [commit],
  );

  const focusChart = useCallback(
    (id: string) => {
      commit((prev) => {
        const maxZ = prev.reduce((m, s) => Math.max(m, s.zIndex), 10);
        return prev.map((s) =>
          s.id === id ? { ...s, status: 'open' as const, zIndex: maxZ + 1 } : s,
        );
      });
    },
    [commit],
  );

  const minimizeChart = useCallback(
    (id: string) => {
      commit((prev) => prev.map((s) => (s.id === id ? { ...s, status: 'minimized' as const } : s)));
    },
    [commit],
  );

  const restoreChart = useCallback(
    (id: string) => {
      focusChart(id);
    },
    [focusChart],
  );

  const closeChart = useCallback(
    (id: string) => {
      commit((prev) => prev.filter((s) => s.id !== id));
    },
    [commit],
  );

  const moveChart = useCallback(
    (id: string, pos: { x: number; y: number }) => {
      commit((prev) =>
        prev.map((s) =>
          s.id === id
            ? { ...s, x: Math.max(0, pos.x), y: Math.max(0, pos.y) }
            : s,
        ),
      );
    },
    [commit],
  );

  const resizeChart = useCallback(
    (id: string, size: { w: number; h: number }) => {
      commit((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                w: Math.max(360, size.w),
                h: Math.max(280, size.h),
              }
            : s,
        ),
      );
    },
    [commit],
  );

  const setRangeDays = useCallback(
    (id: string, days: number) => {
      commit((prev) => prev.map((s) => (s.id === id ? { ...s, rangeDays: days } : s)));
    },
    [commit],
  );

  const api = useMemo(
    () => ({
      sessions,
      openChart,
      focusChart,
      minimizeChart,
      restoreChart,
      closeChart,
      moveChart,
      resizeChart,
      setRangeDays,
    }),
    [
      sessions,
      openChart,
      focusChart,
      minimizeChart,
      restoreChart,
      closeChart,
      moveChart,
      resizeChart,
      setRangeDays,
    ],
  );

  return (
    <ChartWorkspaceContext.Provider value={api}>{children}</ChartWorkspaceContext.Provider>
  );
}

export function useChartWorkspace() {
  const ctx = useContext(ChartWorkspaceContext);
  if (!ctx) {
    throw new Error('useChartWorkspace must be used within ChartWorkspaceProvider');
  }
  return ctx;
}

/** Safe for optional mount points — returns null outside provider. */
export function useChartWorkspaceOptional() {
  return useContext(ChartWorkspaceContext);
}

export function parseChartToolArgs(argsJson?: string): ChartTokenRef | null {
  if (!argsJson?.trim()) return null;
  try {
    const args = JSON.parse(argsJson) as Record<string, unknown>;
    const address = String(args.tokenAddress ?? args.token_address ?? args.address ?? '').trim();
    if (!address) return null;
    const chain = String(args.chain ?? args.chainId ?? 'ethereum').trim().toLowerCase() || 'ethereum';
    const symbol =
      typeof args.symbol === 'string'
        ? args.symbol
        : typeof args.token_symbol === 'string'
          ? args.token_symbol
          : null;
    return { chain, address, symbol };
  } catch {
    return null;
  }
}
