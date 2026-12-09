export type ChartCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
};

export function chartCandle(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume?: number,
): ChartCandle | null {
  if (![time, open, high, low, close].every((n) => Number.isFinite(n))) return null;
  const unix = time > 1e12 ? Math.floor(time / 1000) : Math.floor(time);
  if (unix <= 0 || high < low) return null;
  const candle: ChartCandle = { time: unix, open, high, low, close };
  if (volume != null && Number.isFinite(volume)) candle.volume = volume;
  return candle;
}

export function sortCandles(rows: ChartCandle[]): ChartCandle[] {
  const byTime = new Map<number, ChartCandle>();
  for (const row of rows) byTime.set(row.time, row);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function filterCandleWindow(
  rows: ChartCandle[],
  from?: string,
  to?: string,
): ChartCandle[] {
  const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? Date.parse(`${from}T00:00:00Z`) / 1000 : null;
  const end = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? Date.parse(`${to}T23:59:59Z`) / 1000 : null;
  if (start == null && end == null) return rows;
  return rows.filter((row) => {
    if (start != null && row.time < start) return false;
    if (end != null && row.time > end) return false;
    return true;
  });
}
