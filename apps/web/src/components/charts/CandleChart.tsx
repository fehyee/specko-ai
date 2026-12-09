'use client';

import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type Time,
} from 'lightweight-charts';

import type { OhlcvCandle } from '@/lib/token-ohlcv';

type Props = {
  candles: OhlcvCandle[];
  className?: string;
};

/** How many bars to show on open — keeps candle width normal (not stretched). */
const VISIBLE_BARS = 64;
const BAR_SPACING = 7;

function toSeriesData(candles: OhlcvCandle[]): CandlestickData<Time>[] {
  return candles.map((c) => ({
    time: c.time as Time,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
  }));
}

function showRecentBars(chart: IChartApi, count: number) {
  const len = Math.max(count, 1);
  const from = Math.max(-0.5, len - VISIBLE_BARS - 0.5);
  const to = len - 0.5 + 3; // small right padding for “live” edge
  chart.timeScale().setVisibleLogicalRange({ from, to });
}

export function CandleChart({ candles, className }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const primedRef = useRef(false);
  const lastLenRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: 'rgba(180, 190, 200, 0.85)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.04)' },
        horzLines: { color: 'rgba(255,255,255,0.04)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        scaleMargins: { top: 0.12, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        timeVisible: true,
        secondsVisible: false,
        barSpacing: BAR_SPACING,
        minBarSpacing: 3,
        rightOffset: 4,
        shiftVisibleRangeOnNewBar: true,
      },
      crosshair: {
        vertLine: { color: 'rgba(120, 200, 255, 0.35)' },
        horzLine: { color: 'rgba(120, 200, 255, 0.35)' },
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#3dd68c',
      downColor: '#f07178',
      borderUpColor: '#3dd68c',
      borderDownColor: '#f07178',
      wickUpColor: '#3dd68c',
      wickDownColor: '#f07178',
    });

    chartRef.current = chart;
    seriesRef.current = series;
    primedRef.current = false;
    lastLenRef.current = 0;

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      primedRef.current = false;
      lastLenRef.current = 0;
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || !candles.length) return;

    const data = toSeriesData(candles);
    const prevLen = lastLenRef.current;
    const visible = chart.timeScale().getVisibleLogicalRange();

    // Live tick: only the forming candle changed — update in place (smooth).
    if (
      primedRef.current &&
      prevLen > 0 &&
      data.length === prevLen &&
      data[data.length - 1]
    ) {
      series.update(data[data.length - 1]!);
      lastLenRef.current = data.length;
      return;
    }

    // New bar appended while following the live edge.
    if (
      primedRef.current &&
      prevLen > 0 &&
      data.length === prevLen + 1 &&
      data[data.length - 1]
    ) {
      series.update(data[data.length - 1]!);
      lastLenRef.current = data.length;
      return;
    }

    series.setData(data);
    lastLenRef.current = data.length;

    if (!primedRef.current) {
      showRecentBars(chart, data.length);
      primedRef.current = true;
      return;
    }

    // Keep the user's zoom/pan across full refreshes when possible.
    if (visible) {
      chart.timeScale().setVisibleLogicalRange(visible);
    } else {
      showRecentBars(chart, data.length);
    }
  }, [candles]);

  return <div ref={containerRef} className={className ?? 'h-full w-full'} />;
}
