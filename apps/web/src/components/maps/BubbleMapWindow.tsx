'use client';

import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';

import { BubblemapsMap } from '@/components/maps/BubblemapsMap';
import { useBubbleMapWorkspace, type BubbleMapSession } from '@/lib/bubblemap-workspace';
import { shortAddress } from '@/lib/entities';
import {
  floatingFullscreenBounds,
  isCompactFloatingViewport,
} from '@/lib/floating-viewport';

type Props = {
  session: BubbleMapSession;
};

export function BubbleMapWindow({ session }: Props) {
  const {
    focusBubbleMap,
    minimizeBubbleMap,
    closeBubbleMap,
    moveBubbleMap,
    resizeBubbleMap,
  } = useBubbleMapWorkspace();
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
  const appliedMobile = useRef(false);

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
    moveBubbleMap(session.id, { x: bounds.x, y: bounds.y });
    resizeBubbleMap(session.id, { w: bounds.w, h: bounds.h });
    setMaximized(true);
  }, [moveBubbleMap, resizeBubbleMap, session.id, session.x, session.y, session.w, session.h]);

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const state = drag.current;
      if (!state) return;
      if (maximized) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (state.mode === 'move') {
        moveBubbleMap(session.id, { x: state.originX + dx, y: state.originY + dy });
      } else {
        resizeBubbleMap(session.id, {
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
  }, [moveBubbleMap, resizeBubbleMap, session.id, maximized]);

  function toggleMaximize() {
    if (maximized) {
      moveBubbleMap(session.id, {
        x: restoreBounds.current.x,
        y: restoreBounds.current.y,
      });
      resizeBubbleMap(session.id, {
        w: restoreBounds.current.w,
        h: restoreBounds.current.h,
      });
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
    moveBubbleMap(session.id, { x: bounds.x, y: bounds.y });
    resizeBubbleMap(session.id, { w: bounds.w, h: bounds.h });
    setMaximized(true);
  }

  if (session.status !== 'open') return null;

  return (
    <div
      role="dialog"
      aria-label={`${session.symbol} bubble map`}
      onMouseDown={() => focusBubbleMap(session.id)}
      className="fixed flex flex-col overflow-hidden border border-sic-border bg-sic-surface shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      style={{
        left: session.x,
        top: session.y,
        width: session.w,
        height: session.h,
        zIndex: 185 + session.zIndex,
      }}
    >
      <div
        className="flex shrink-0 cursor-grab items-center gap-2 border-b border-sic-border bg-sic-background/60 px-3 py-2 active:cursor-grabbing"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest('button,a')) return;
          if (maximized) return;
          focusBubbleMap(session.id);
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
            <span className="ml-2 font-mono text-[10px] text-sic-muted">map · {session.chain}</span>
          </p>
          <p className="truncate font-mono text-[10px] text-sic-muted">
            {shortAddress(session.address, 5)}
          </p>
        </div>
        <div className="flex items-center">
          <button
            type="button"
            title="Minimize"
            onClick={() => minimizeBubbleMap(session.id)}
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
            {maximized ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Close"
            onClick={() => closeBubbleMap(session.id)}
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-danger"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-sic-background/30">
        <BubblemapsMap
          key={`${session.chain}-${session.address}`}
          chain={session.chain}
          address={session.address}
          title={`${session.symbol} bubble map`}
          className="h-full w-full border-0"
        />
      </div>

      {!maximized ? (
        <div
          className="absolute right-0 bottom-0 z-10 h-4 w-4 cursor-se-resize"
          onPointerDown={(event) => {
            event.stopPropagation();
            focusBubbleMap(session.id);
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
