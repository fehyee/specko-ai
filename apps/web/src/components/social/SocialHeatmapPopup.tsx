'use client';

import { useEffect } from 'react';
import { Loader2, X } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { SocialHeatmap } from '@/components/social/SocialHeatmap';
import type { SocialBoardRow } from '@/lib/social-desk';

type Props = {
  open: boolean;
  onClose: () => void;
  items: SocialBoardRow[];
  signalCount?: number;
  hotCount?: number;
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyNode?: React.ReactNode;
  activeTopic?: string;
  onSelect: (topic: string) => void;
};

/** Quick-look overlay for the social heat map — does not change the News Pulse page layout. */
export function SocialHeatmapPopup({
  open,
  onClose,
  items,
  signalCount,
  hotCount,
  loading,
  error,
  empty,
  emptyNode,
  activeTopic,
  onSelect,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const subtitle =
    signalCount != null
      ? `${signalCount} movers · ${hotCount ?? 0} hot`
      : 'Top gainers by chain';

  return (
    <div
      className="fixed inset-0 z-[220] flex items-end justify-center p-3 sm:items-center sm:p-6"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        aria-label="Close heat map"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="social-heatmap-popup-title"
        className={cn(
          'relative flex max-h-[min(88vh,720px)] w-full max-w-2xl flex-col overflow-hidden',
          'border border-sic-border bg-sic-background shadow-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-sic-border px-4 py-3">
          <div className="min-w-0">
            <p
              id="social-heatmap-popup-title"
              className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase"
            >
              Social heat map
            </p>
            <p className="mt-0.5 text-sm text-sic-foreground">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-sic-border text-sic-muted hover:text-sic-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sic-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading heat map…
            </div>
          ) : error ? (
            <p className="px-4 py-10 text-center text-sm text-sic-danger">{error}</p>
          ) : empty ? (
            emptyNode ?? (
              <p className="px-4 py-10 text-center text-sm text-sic-muted">No hot tokens right now.</p>
            )
          ) : (
            <SocialHeatmap
              items={items}
              activeTopic={activeTopic}
              onSelect={(topic) => {
                onSelect(topic);
                onClose();
              }}
              className="sm:grid-cols-3 lg:grid-cols-4"
            />
          )}
        </div>
      </div>
    </div>
  );
}
