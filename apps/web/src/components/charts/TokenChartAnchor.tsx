'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { MiniSparkChart } from '@/components/charts/MiniSparkChart';
import { CopyAddressButton } from '@/components/ui/CopyAddressButton';
import { useToast } from '@/components/ui/toast';
import { useBubbleMapWorkspaceOptional } from '@/lib/bubblemap-workspace';
import { isBubblemapsSupported } from '@/lib/bubblemaps-embeds';
import { useChartWorkspaceOptional, type ChartTokenRef } from '@/lib/chart-workspace';
import { dateRangeForDays, fetchTokenOhlcv, timeframeForDays } from '@/lib/token-ohlcv';
import { shortAddress } from '@/lib/entities';

type Props = {
  token: ChartTokenRef;
  children: ReactNode;
  className?: string;
};

type MenuState = { x: number; y: number } | null;

const LONG_PRESS_MS = 480;
const MOVE_CANCEL_PX = 10;

export function TokenChartAnchor({ token, children, className }: Props) {
  const charts = useChartWorkspaceOptional();
  const maps = useBubbleMapWorkspaceOptional();
  const { push: pushToast } = useToast();
  const tipId = useId();
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState>(null);
  const [tipPos, setTipPos] = useState({ top: 0, left: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressFired = useRef(false);
  const mapSupported = isBubblemapsSupported(token.chain);

  const range = dateRangeForDays(7);
  const timeframe = timeframeForDays(7);
  const previewQuery = useQuery({
    queryKey: ['token-ohlcv-preview', token.chain, token.address, range.from, range.to, timeframe],
    queryFn: () => fetchTokenOhlcv(token.chain, token.address, { ...range, timeframe }),
    staleTime: 90_000,
    enabled: hoverOpen,
    retry: 1,
  });

  useEffect(() => {
    setMounted(true);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenu(null);
    }
    function onPointer() {
      setMenu(null);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menu]);

  function placeTooltip() {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 280;
    const height = 200;
    const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left));
    const below = rect.bottom + 8;
    const top =
      below + height > window.innerHeight - 12
        ? Math.max(12, rect.top - height - 8)
        : below;
    setTipPos({ top, left });
  }

  function showHover() {
    if (menu) return;
    // Touch devices don't get hover previews — long-press opens the menu instead
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      placeTooltip();
      setHoverOpen(true);
    }, 180);
  }

  function hideHover() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHoverOpen(false), 160);
  }

  function keepHover() {
    if (timer.current) clearTimeout(timer.current);
  }

  function openMenuAt(clientX: number, clientY: number) {
    if (timer.current) clearTimeout(timer.current);
    setHoverOpen(false);
    const pad = 8;
    const menuW = 180;
    const menuH = mapSupported ? 120 : 88;
    const x = Math.min(window.innerWidth - menuW - pad, Math.max(pad, clientX));
    const y = Math.min(window.innerHeight - menuH - pad, Math.max(pad, clientY));
    setMenu({ x, y });
  }

  function clearLongPress() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressOrigin.current = null;
  }

  function openChart() {
    charts?.openChart(token);
    setHoverOpen(false);
    setMenu(null);
  }

  function openMap() {
    if (!maps) return;
    if (!isBubblemapsSupported(token.chain)) {
      pushToast({
        tone: 'warning',
        title: 'Map unavailable',
        description: `Bubblemaps does not support ${token.chain} yet.`,
      });
      setHoverOpen(false);
      setMenu(null);
      return;
    }
    maps.openBubbleMap(token);
    setHoverOpen(false);
    setMenu(null);
  }

  function onContextMenu(event: ReactMouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    openMenuAt(event.clientX, event.clientY);
  }

  function onPointerDown(event: ReactPointerEvent) {
    if (event.pointerType === 'mouse') return;
    longPressFired.current = false;
    longPressOrigin.current = { x: event.clientX, y: event.clientY };
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      const origin = longPressOrigin.current;
      if (origin) openMenuAt(origin.x, origin.y);
      clearLongPress();
    }, LONG_PRESS_MS);
  }

  function onPointerMove(event: ReactPointerEvent) {
    const origin = longPressOrigin.current;
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
      clearLongPress();
    }
  }

  function onPointerUp() {
    clearLongPress();
  }

  const candles = previewQuery.data?.candles ?? [];
  const last = candles[candles.length - 1];
  const first = candles[0];
  const changePct =
    last && first && first.close ? ((last.close - first.close) / first.close) * 100 : null;
  const symbol = (token.symbol?.trim() || shortAddress(token.address)).toUpperCase();
  const profileHref = `/app/tokens/${encodeURIComponent(token.chain)}/${encodeURIComponent(token.address)}`;

  return (
    <>
      <span
        ref={wrapRef}
        className={cn('relative inline-flex max-w-full touch-manipulation select-none', className)}
        onPointerEnter={showHover}
        onPointerLeave={hideHover}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={onContextMenu}
        onClickCapture={(event) => {
          if (longPressFired.current) {
            event.preventDefault();
            event.stopPropagation();
            longPressFired.current = false;
          }
        }}
        aria-describedby={hoverOpen ? tipId : undefined}
        title="Long-press or right-click for chart / map"
      >
        {children}
      </span>

      {hoverOpen && mounted && !menu
        ? createPortal(
            <div
              id={tipId}
              role="tooltip"
              className="fixed z-[220] w-[280px] border border-sic-border bg-sic-surface p-3 shadow-[0_16px_48px_rgba(0,0,0,0.5)]"
              style={{ top: tipPos.top, left: tipPos.left }}
              onPointerEnter={keepHover}
              onPointerLeave={hideHover}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-display text-sm text-sic-foreground">{symbol}</p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <p className="truncate font-mono text-[10px] text-sic-muted">
                      {token.chain} · {shortAddress(token.address)}
                    </p>
                    <CopyAddressButton address={token.address} size="sm" />
                  </div>
                </div>
                {changePct != null ? (
                  <span
                    className={cn(
                      'font-mono text-[11px]',
                      changePct >= 0 ? 'text-sic-success' : 'text-sic-danger',
                    )}
                  >
                    {changePct >= 0 ? '+' : ''}
                    {changePct.toFixed(1)}%
                  </span>
                ) : null}
              </div>

              <div className="mt-2 h-16 border border-sic-border/60 bg-sic-background/40">
                {previewQuery.isLoading ? (
                  <div className="flex h-full items-center justify-center text-sic-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  </div>
                ) : candles.length ? (
                  <MiniSparkChart
                    candles={candles}
                    positive={(changePct ?? 0) >= 0}
                    className="h-16 w-full"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center px-2 text-center font-mono text-[10px] text-sic-muted">
                    {previewQuery.isError ? 'Preview failed' : 'Preview unavailable'}
                  </div>
                )}
              </div>

              <p className="mt-2 font-mono text-[10px] text-sic-muted">
                Right-click or long-press for chart / map
              </p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={openChart}
                  className={cn(
                    'sic-btn-noise inline-flex h-8 flex-1 items-center justify-center bg-sic-primary text-xs font-medium text-sic-background',
                    'hover:bg-sic-primary/90',
                  )}
                >
                  <span className="relative z-[1]">Open chart</span>
                </button>
                {mapSupported && maps ? (
                  <button
                    type="button"
                    onClick={openMap}
                    className={cn(
                      'inline-flex h-8 flex-1 items-center justify-center border border-sic-border text-xs font-medium text-sic-foreground',
                      'hover:border-sic-primary/40 hover:bg-sic-primary-muted/30',
                    )}
                  >
                    Open map
                  </button>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}

      {menu && mounted
        ? createPortal(
            <div
              role="menu"
              className="fixed z-[230] min-w-[180px] border border-sic-border bg-sic-surface py-1 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
              style={{ top: menu.y, left: menu.x }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                role="menuitem"
                className="block w-full px-3 py-2 text-left text-sm text-sic-foreground hover:bg-sic-primary-muted/40"
                onClick={openChart}
              >
                Open chart
              </button>
              {mapSupported && maps ? (
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-2 text-left text-sm text-sic-foreground hover:bg-sic-primary-muted/40"
                  onClick={openMap}
                >
                  Open map
                </button>
              ) : null}
              <a
                role="menuitem"
                href={profileHref}
                className="block w-full px-3 py-2 text-left text-sm text-sic-muted hover:bg-sic-primary-muted/40 hover:text-sic-foreground"
                onClick={() => setMenu(null)}
              >
                Open token profile
              </a>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
