'use client';

import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type AreaData,
  type Time,
} from 'lightweight-charts';

import type { OhlcvCandle } from '@/lib/token-ohlcv';

type Props = {
  candles: OhlcvCandle[];
  className?: string;
  positive?: boolean;
};

export function MiniSparkChart({ candles, className, positive = true }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const line = positive ? '#3dd68c' : '#f07178';
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: 'transparent',
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { visible: false },
      },
      rightPriceScale: { visible: false },
      timeScale: { visible: false },
      crosshair: { mode: 0 },
      handleScroll: false,
      handleScale: false,
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: line,
      topColor: positive ? 'rgba(61, 214, 140, 0.28)' : 'rgba(240, 113, 120, 0.28)',
      bottomColor: 'rgba(0,0,0,0)',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const data: AreaData<Time>[] = candles.map((c) => ({
      time: c.time as Time,
      value: c.close,
    }));
    series.setData(data);
    if (data.length) chart.timeScale().fitContent();

    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, positive]);

  return <div ref={containerRef} className={className ?? 'h-16 w-full'} />;
}
