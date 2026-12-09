'use client';

import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { TokenCandlePanel } from '@/components/charts/TokenCandlePanel';
import { TradingViewChart } from '@/components/charts/TradingViewChart';
import { pickDefaultProvider, resolveTradingViewSymbol } from '@/lib/chart-embeds';
import { CHART_TIMEFRAMES, type ChartTimeframeId } from '@/lib/token-ohlcv';
import { useChartWorkspace, type ChartSession } from '@/lib/chart-workspace';
import { shortAddress } from '@/lib/entities';
import {
  floatingFullscreenBounds,
  isCompactFloatingViewport,
} from '@/lib/floating-viewport';

type Props = {
  session: ChartSession;
};

export function ChartWindow({ session }: Props) {
  const { focusChart, minimizeChart, closeChart, moveChart, resizeChart } = useChartWorkspace();
  const drag = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
  } | null>(null);
  const restoreBounds = useRef({
    x: session.x,
    y: session.y,
    w: session.w,
    h: session.h,
  });
  const [maximized, setMaximized] = useState(() => isCompactFloatingViewport());
  const [timeframe, setTimeframe] = useState<ChartTimeframeId>('1h');
  const appliedMobile = useRef(false);

  const tvSymbol = resolveTradingViewSymbol({
    chain: session.chain,
    address: session.address,
    symbol: session.symbol,
  });
  const useTv =
    pickDefaultProvider({
      chain: session.chain,
      address: session.address,
      symbol: session.symbol,
    }) === 'tradingview' && Boolean(tvSymbol);

  useEffect(() => {
    if (appliedMobile.current) return;
    if (!isCompactFloatingViewport()) return;
    appliedMobile.current = true;
    restoreBounds.current = {
      x: session.x,
      y: session.y,
      w: session.w,
      h: session.h,
    };
    const bounds = floatingFullscreenBounds(8);
    moveChart(session.id, { x: bounds.x, y: bounds.y });
    resizeChart(session.id, { w: bounds.w, h: bounds.h });
    setMaximized(true);
  }, [moveChart, resizeChart, session.id, session.x, session.y, session.w, session.h]);

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const state = drag.current;
      if (!state) return;
      if (maximized) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (state.mode === 'move') {
        moveChart(session.id, { x: state.originX + dx, y: state.originY + dy });
      } else {
        resizeChart(session.id, {
          w: state.originW + dx,
          h: state.originH + dy,
        });
      }
    }
    function onUp() {
      drag.current = null;
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [moveChart, resizeChart, session.id, maximized]);

  function toggleMaximize() {
    if (maximized) {
      moveChart(session.id, { x: restoreBounds.current.x, y: restoreBounds.current.y });
      resizeChart(session.id, { w: restoreBounds.current.w, h: restoreBounds.current.h });
      setMaximized(false);
      return;
    }
    restoreBounds.current = {
      x: session.x,
      y: session.y,
      w: session.w,
      h: session.h,
    };
    const bounds = floatingFullscreenBounds(isCompactFloatingViewport() ? 8 : 12);
    moveChart(session.id, { x: bounds.x, y: bounds.y });
    resizeChart(session.id, { w: bounds.w, h: bounds.h });
    setMaximized(true);
  }

  if (session.status !== 'open') return null;

  return (
    <div
      role="dialog"
      aria-label={`${session.symbol} chart`}
      onMouseDown={() => focusChart(session.id)}
      className="fixed flex flex-col overflow-hidden border border-sic-border bg-sic-surface shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      style={{
        left: session.x,
        top: session.y,
        width: session.w,
        height: session.h,
        zIndex: 180 + session.zIndex,
      }}
    >
      <div
        className="flex shrink-0 cursor-grab items-center gap-2 border-b border-sic-border bg-sic-background/60 px-3 py-2 active:cursor-grabbing"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest('button,a')) return;
          if (maximized) return;
          focusChart(session.id);
          drag.current = {
            mode: 'move',
            startX: event.clientX,
            startY: event.clientY,
            originX: session.x,
            originY: session.y,
            originW: session.w,
            originH: session.h,
          };
        }}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm tracking-wide text-sic-foreground">
            {session.symbol}
            <span className="ml-2 font-mono text-[10px] text-sic-muted">{session.chain}</span>
          </p>
          <p className="truncate font-mono text-[10px] text-sic-muted">
            {shortAddress(session.address, 5)}
          </p>
        </div>
        <div className="flex items-center">
          <button
            type="button"
            title="Minimize"
            onClick={() => minimizeChart(session.id)}
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-foreground"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={maximized ? 'Restore' : 'Maximize'}
            onClick={toggleMaximize}
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-foreground"
          >
            {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title="Close"
            onClick={() => closeChart(session.id)}
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-danger"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col bg-sic-background/30">
        {useTv && tvSymbol ? (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-2">
              {CHART_TIMEFRAMES.map((item) => {
                const on = timeframe === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTimeframe(item.id)}
                    className={cn(
                      'border px-2.5 py-1 font-mono text-[10px] tracking-wide uppercase',
                      on
                        ? 'border-sic-primary/50 bg-sic-primary/10 text-sic-primary'
                        : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <TradingViewChart
              key={`${tvSymbol}-${timeframe}`}
              symbol={tvSymbol}
              interval={CHART_TIMEFRAMES.find((item) => item.id === timeframe)?.tv ?? '60'}
              className="min-h-0 flex-1"
            />
          </>
        ) : (
          <TokenCandlePanel
            key={`${session.chain}-${session.address}`}
            chain={session.chain}
            address={session.address}
            className="h-full w-full"
          />
        )}
      </div>

      {!maximized ? (
        <div
          className="absolute right-0 bottom-0 z-10 h-4 w-4 cursor-se-resize"
          onPointerDown={(event) => {
            event.stopPropagation();
            focusChart(session.id);
            drag.current = {
              mode: 'resize',
              startX: event.clientX,
              startY: event.clientY,
              originX: session.x,
              originY: session.y,
              originW: session.w,
              originH: session.h,
            };
          }}
          aria-hidden
        />
      ) : null}
    </div>
  );
}
