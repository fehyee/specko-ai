'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { useBubbleMapWorkspace } from '@/lib/bubblemap-workspace';
import { useChartWorkspace } from '@/lib/chart-workspace';

/** Single bottom dock for minimized charts + maps (avoids stacked bars). */
export function FloatingWorkspaceDock() {
  const charts = useChartWorkspace();
  const maps = useBubbleMapWorkspace();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const chartMin = charts.sessions.filter((s) => s.status === 'minimized');
  const mapMin = maps.sessions.filter((s) => s.status === 'minimized');
  if (!chartMin.length && !mapMin.length) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[190] flex justify-center px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:pb-3">
      <div className="pointer-events-auto flex max-w-full items-end gap-1 overflow-x-auto border border-sic-border bg-sic-surface/95 p-1.5 shadow-[0_-8px_40px_rgba(0,0,0,0.45)] backdrop-blur-md">
        {chartMin.map((session) => (
          <div
            key={`chart:${session.id}`}
            className="flex shrink-0 items-center border border-sic-border bg-sic-background/70"
          >
            <button
              type="button"
              onClick={() => {
                charts.restoreChart(session.id);
                charts.focusChart(session.id);
              }}
              className={cn(
                'max-w-[160px] truncate px-3 py-1.5 text-left text-xs text-sic-foreground',
                'hover:bg-sic-primary-muted/40',
              )}
              title={`${session.symbol} chart · ${session.chain}`}
            >
              <span className="font-medium">{session.symbol}</span>
              <span className="ml-1.5 font-mono text-[10px] text-sic-muted">chart</span>
            </button>
            <button
              type="button"
              aria-label={`Close ${session.symbol} chart`}
              onClick={() => charts.closeChart(session.id)}
              className="inline-flex h-8 w-7 items-center justify-center border-l border-sic-border text-sic-muted hover:text-sic-danger"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {mapMin.map((session) => (
          <div
            key={`map:${session.id}`}
            className="flex shrink-0 items-center border border-sic-border bg-sic-background/70"
          >
            <button
              type="button"
              onClick={() => {
                maps.restoreBubbleMap(session.id);
                maps.focusBubbleMap(session.id);
              }}
              className={cn(
                'max-w-[160px] truncate px-3 py-1.5 text-left text-xs text-sic-foreground',
                'hover:bg-sic-primary-muted/40',
              )}
              title={`${session.symbol} map · ${session.chain}`}
            >
              <span className="font-medium">{session.symbol}</span>
              <span className="ml-1.5 font-mono text-[10px] text-sic-muted">map</span>
            </button>
            <button
              type="button"
              aria-label={`Close ${session.symbol} map`}
              onClick={() => maps.closeBubbleMap(session.id)}
              className="inline-flex h-8 w-7 items-center justify-center border-l border-sic-border text-sic-muted hover:text-sic-danger"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
