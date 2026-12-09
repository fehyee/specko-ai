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

export type BubbleMapTokenRef = {
  chain: string;
  address: string;
  symbol?: string | null;
};

export type BubbleMapSession = {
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
};

type BubbleMapWorkspaceApi = {
  sessions: BubbleMapSession[];
  openBubbleMap: (token: BubbleMapTokenRef, opts?: { focus?: boolean }) => string;
  focusBubbleMap: (id: string) => void;
  minimizeBubbleMap: (id: string) => void;
  restoreBubbleMap: (id: string) => void;
  closeBubbleMap: (id: string) => void;
  moveBubbleMap: (id: string, pos: { x: number; y: number }) => void;
  resizeBubbleMap: (id: string, size: { w: number; h: number }) => void;
};

const STORAGE_KEY = 'sic.bubblemap.workspace.v1';
const EVENT = 'sic-bubblemap-workspace';

const DEFAULT_W = 760;
const DEFAULT_H = 560;

function mapId(chain: string, address: string) {
  return `bm:${chain.trim().toLowerCase()}:${address.trim().toLowerCase()}`;
}

function displaySymbol(token: BubbleMapTokenRef) {
  return (token.symbol?.trim() || `${token.address.slice(0, 6)}…`).toUpperCase();
}

function cascadeOffset(index: number) {
  return (index % 6) * 28;
}

function loadSessions(): BubbleMapSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BubbleMapSession[];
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

function persist(sessions: BubbleMapSession[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: sessions }));
}

const BubbleMapWorkspaceContext = createContext<BubbleMapWorkspaceApi | null>(null);

export function BubbleMapWorkspaceProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<BubbleMapSession[]>([]);

  useEffect(() => {
    setSessions(loadSessions());
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<BubbleMapSession[]>).detail;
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

  const commit = useCallback((updater: (prev: BubbleMapSession[]) => BubbleMapSession[]) => {
    setSessions((prev) => {
      const next = updater(prev);
      persist(next);
      return next;
    });
  }, []);

  const openBubbleMap = useCallback(
    (token: BubbleMapTokenRef, opts?: { focus?: boolean }) => {
      const id = mapId(token.chain, token.address);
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
        const next: BubbleMapSession = {
          id,
          chain: token.chain.trim().toLowerCase(),
          address: token.address.trim(),
          symbol: displaySymbol(token),
          status: 'open',
          x: 96 + offset,
          y: 96 + offset,
          w: DEFAULT_W,
          h: DEFAULT_H,
          zIndex: maxZ + 1,
        };
        return [...prev, next];
      });
      return id;
    },
    [commit],
  );

  const focusBubbleMap = useCallback(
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

  const minimizeBubbleMap = useCallback(
    (id: string) => {
      commit((prev) =>
        prev.map((s) => (s.id === id ? { ...s, status: 'minimized' as const } : s)),
      );
    },
    [commit],
  );

  const restoreBubbleMap = useCallback(
    (id: string) => {
      focusBubbleMap(id);
    },
    [focusBubbleMap],
  );

  const closeBubbleMap = useCallback(
    (id: string) => {
      commit((prev) => prev.filter((s) => s.id !== id));
    },
    [commit],
  );

  const moveBubbleMap = useCallback(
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

  const resizeBubbleMap = useCallback(
    (id: string, size: { w: number; h: number }) => {
      commit((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                w: Math.max(400, size.w),
                h: Math.max(320, size.h),
              }
            : s,
        ),
      );
    },
    [commit],
  );

  const api = useMemo(
    () => ({
      sessions,
      openBubbleMap,
      focusBubbleMap,
      minimizeBubbleMap,
      restoreBubbleMap,
      closeBubbleMap,
      moveBubbleMap,
      resizeBubbleMap,
    }),
    [
      sessions,
      openBubbleMap,
      focusBubbleMap,
      minimizeBubbleMap,
      restoreBubbleMap,
      closeBubbleMap,
      moveBubbleMap,
      resizeBubbleMap,
    ],
  );

  return (
    <BubbleMapWorkspaceContext.Provider value={api}>
      {children}
    </BubbleMapWorkspaceContext.Provider>
  );
}

export function useBubbleMapWorkspace() {
  const ctx = useContext(BubbleMapWorkspaceContext);
  if (!ctx) {
    throw new Error('useBubbleMapWorkspace must be used within BubbleMapWorkspaceProvider');
  }
  return ctx;
}

/** Safe for optional mount points — returns null outside provider. */
export function useBubbleMapWorkspaceOptional() {
  return useContext(BubbleMapWorkspaceContext);
}
