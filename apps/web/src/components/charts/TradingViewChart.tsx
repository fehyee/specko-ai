'use client';

import { useEffect, useId, useRef } from 'react';

declare global {
  interface Window {
    TradingView?: {
      widget: new (options: Record<string, unknown>) => { remove?: () => void };
    };
  }
}

let tvScriptPromise: Promise<void> | null = null;

function loadTradingViewScript() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.TradingView) return Promise.resolve();
  if (tvScriptPromise) return tvScriptPromise;
  tvScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-sic-tradingview]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('TradingView script failed')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.dataset.sicTradingview = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('TradingView script failed'));
    document.head.appendChild(script);
  });
  return tvScriptPromise;
}

type Props = {
  symbol: string;
  interval: string;
  className?: string;
};

export function TradingViewChart({ symbol, interval, className }: Props) {
  const reactId = useId().replace(/:/g, '');
  const containerId = `sic_tv_${reactId}`;
  const widgetRef = useRef<{ remove?: () => void } | null>(null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        await loadTradingViewScript();
        if (cancelled || !window.TradingView) return;
        // Clear previous widget DOM
        const el = document.getElementById(containerId);
        if (el) el.innerHTML = '';
        widgetRef.current = new window.TradingView.widget({
          autosize: true,
          symbol,
          interval,
          timezone: 'Etc/UTC',
          theme: 'dark',
          style: '1',
          locale: 'en',
          toolbar_bg: '#0b0d10',
          enable_publishing: false,
          hide_side_toolbar: false,
          allow_symbol_change: true,
          container_id: containerId,
          studies: ['Volume@tv-basicstudies'],
          backgroundColor: '#0b0d10',
          gridColor: 'rgba(255,255,255,0.04)',
        });
      } catch {
        // Widget failed to mount.
      }
    })();

    return () => {
      cancelled = true;
      try {
        widgetRef.current?.remove?.();
      } catch {
        // ignore
      }
      widgetRef.current = null;
      const el = document.getElementById(containerId);
      if (el) el.innerHTML = '';
    };
  }, [symbol, interval, containerId]);

  return (
    <div className={className ?? 'h-full w-full'}>
      <div id={containerId} className="h-full w-full" />
    </div>
  );
}
