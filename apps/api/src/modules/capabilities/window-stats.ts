/**
 * Token window stats: resolve user-requested periods to provider-capable windows,
 * then compute mean/median/volume/% from sampled DEX / who-bought-sold boards.
 *
 * Honesty: providers set the timeline grid — we map and disclose effectiveWindow.
 */

export type SpotTimeframe = '5m' | '1h' | '6h' | '12h' | '1d' | '7d';

export type WindowRequest = {
  lookbackMinutes?: number | null;
  lookbackHours?: number | null;
  lookbackDays?: number | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

export type ResolvedWindow = {
  requestedLabel: string;
  requestedFromIso: string;
  requestedToIso: string;
  effectiveLabel: string;
  effectiveFromIso: string;
  effectiveToIso: string;
  /** Days for dated provider boards (who-bought, dex trades). Min 1. */
  lookbackDays: number;
  /** Nearest spot metrics timeframe when feeds only expose enums. */
  spotTimeframe: SpotTimeframe;
  mapped: boolean;
  note: string;
};

export type SideFlowStats = {
  side: 'BUY' | 'SELL';
  sampleSize: number;
  uniqueWallets: number | null;
  meanUsd: number | null;
  medianUsd: number | null;
  totalUsd: number | null;
  minUsd: number | null;
  maxUsd: number | null;
};

export type WindowStatsResult = {
  buy: SideFlowStats | null;
  sell: SideFlowStats | null;
  /** Sum of sampled buy+sell board totals (not necessarily full DEX volume). */
  sampleVolumeUsd: number | null;
  pctBuyVolume: number | null;
  pctSellVolume: number | null;
  /** Provider spot volume for effective spotTimeframe when available. */
  providerSpotVolumeUsd: number | null;
  tradeSampleCount: number;
  note: string;
};

export type TradeVolumeRow = {
  side?: 'BUY' | 'SELL' | null;
  volumeUsd?: number | null;
  address?: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 365;
const SPOT_MS: Array<{ tf: SpotTimeframe; ms: number }> = [
  { tf: '5m', ms: 5 * 60 * 1000 },
  { tf: '1h', ms: 60 * 60 * 1000 },
  { tf: '6h', ms: 6 * 60 * 60 * 1000 },
  { tf: '12h', ms: 12 * 60 * 60 * 1000 },
  { tf: '1d', ms: DAY_MS },
  { tf: '7d', ms: 7 * DAY_MS },
];

function roundNum(n: number, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function roundPct(n: number) {
  return Math.round(n * 1000) / 1000;
}

function median(sortedAsc: number[]) {
  if (!sortedAsc.length) return null;
  const mid = Math.floor(sortedAsc.length / 2);
  if (sortedAsc.length % 2 === 0) {
    return (sortedAsc[mid - 1]! + sortedAsc[mid]!) / 2;
  }
  return sortedAsc[mid]!;
}

function parseIso(value: string | null | undefined): Date | null {
  if (!value || !String(value).trim()) return null;
  const d = new Date(String(value).trim());
  return Number.isFinite(d.getTime()) ? d : null;
}

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

function nearestSpot(durationMs: number): SpotTimeframe {
  let best: SpotTimeframe = '1d';
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const row of SPOT_MS) {
    const diff = Math.abs(row.ms - durationMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row.tf;
    }
  }
  return best;
}

/**
 * Resolve a user window. Default "recent" = 7 days.
 * Dated boards use lookbackDays (ceil). Spot enums map to nearest 5m…7d.
 */
export function resolveStatsWindow(input?: WindowRequest | null): ResolvedWindow {
  const now = new Date();
  const toParsed = parseIso(input?.dateTo ?? null) ?? now;
  let fromParsed = parseIso(input?.dateFrom ?? null);

  let requestedLabel = 'last 7 days (default)';
  if (fromParsed) {
    requestedLabel = `${isoDay(fromParsed)} → ${isoDay(toParsed)}`;
  } else if (
    typeof input?.lookbackMinutes === 'number' &&
    Number.isFinite(input.lookbackMinutes) &&
    input.lookbackMinutes > 0
  ) {
    const mins = Math.min(MAX_RANGE_DAYS * 24 * 60, Math.max(1, Math.floor(input.lookbackMinutes)));
    fromParsed = new Date(toParsed.getTime() - mins * 60 * 1000);
    requestedLabel = `last ${mins} minute${mins === 1 ? '' : 's'}`;
  } else if (
    typeof input?.lookbackHours === 'number' &&
    Number.isFinite(input.lookbackHours) &&
    input.lookbackHours > 0
  ) {
    const hours = Math.min(MAX_RANGE_DAYS * 24, Math.max(1, Math.floor(input.lookbackHours)));
    fromParsed = new Date(toParsed.getTime() - hours * 60 * 60 * 1000);
    requestedLabel = `last ${hours} hour${hours === 1 ? '' : 's'}`;
  } else if (
    typeof input?.lookbackDays === 'number' &&
    Number.isFinite(input.lookbackDays) &&
    input.lookbackDays > 0
  ) {
    const days = Math.min(MAX_RANGE_DAYS, Math.max(1, Math.floor(input.lookbackDays)));
    fromParsed = new Date(toParsed.getTime() - days * DAY_MS);
    requestedLabel = `last ${days} day${days === 1 ? '' : 's'}`;
  } else {
    fromParsed = new Date(toParsed.getTime() - 7 * DAY_MS);
  }

  let durationMs = Math.max(60_000, toParsed.getTime() - fromParsed.getTime());
  if (durationMs > MAX_RANGE_DAYS * DAY_MS) {
    durationMs = MAX_RANGE_DAYS * DAY_MS;
    fromParsed = new Date(toParsed.getTime() - durationMs);
  }

  const lookbackDays = Math.min(
    MAX_RANGE_DAYS,
    Math.max(1, Math.ceil(durationMs / DAY_MS)),
  );
  const spotTimeframe = nearestSpot(durationMs);
  const spotMs = SPOT_MS.find((s) => s.tf === spotTimeframe)!.ms;

  // Effective dated window: day-granular boards can't honor sub-day precisely
  const effectiveFrom = new Date(toParsed.getTime() - lookbackDays * DAY_MS);
  const mapped =
    lookbackDays * DAY_MS - durationMs > 30 * 60 * 1000 ||
    Math.abs(spotMs - durationMs) > 30 * 60 * 1000;

  const notes: string[] = [];
  if (mapped && durationMs < DAY_MS) {
    notes.push(
      `Requested ${requestedLabel}; dated buy/sell boards use a ${lookbackDays}d window (provider day grain). Spot volume uses ${spotTimeframe}.`,
    );
  } else if (mapped) {
    notes.push(
      `Requested ${requestedLabel}; effective dated window is last ${lookbackDays}d; spot volume timeframe ${spotTimeframe}.`,
    );
  } else {
    notes.push(
      `Window last ${lookbackDays}d; spot volume timeframe ${spotTimeframe}.`,
    );
  }

  return {
    requestedLabel,
    requestedFromIso: fromParsed.toISOString(),
    requestedToIso: toParsed.toISOString(),
    effectiveLabel: `last ${lookbackDays} day${lookbackDays === 1 ? '' : 's'}`,
    effectiveFromIso: effectiveFrom.toISOString(),
    effectiveToIso: toParsed.toISOString(),
    lookbackDays,
    spotTimeframe,
    mapped,
    note: notes.join(' '),
  };
}

function sideStats(
  side: 'BUY' | 'SELL',
  volumes: number[],
  addresses: Array<string | null | undefined>,
): SideFlowStats | null {
  const clean = volumes.filter((n) => Number.isFinite(n) && n > 0);
  if (!clean.length) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const total = clean.reduce((a, b) => a + b, 0);
  const uniq = new Set(
    addresses
      .map((a) => (typeof a === 'string' ? a.trim().toLowerCase() : ''))
      .filter(Boolean),
  );
  return {
    side,
    sampleSize: clean.length,
    uniqueWallets: uniq.size > 0 ? uniq.size : null,
    meanUsd: roundNum(total / clean.length, 2),
    medianUsd: roundNum(median(sorted)!, 2),
    totalUsd: roundNum(total, 2),
    minUsd: roundNum(sorted[0]!, 2),
    maxUsd: roundNum(sorted[sorted.length - 1]!, 2),
  };
}

export function buildWindowStats(input: {
  buyVolumes: number[];
  buyAddresses?: Array<string | null | undefined>;
  sellVolumes: number[];
  sellAddresses?: Array<string | null | undefined>;
  tradeRows?: TradeVolumeRow[];
  providerSpotVolumeUsd?: number | null;
  window: ResolvedWindow;
}): WindowStatsResult {
  let buyVolumes = [...input.buyVolumes];
  let buyAddresses = [...(input.buyAddresses ?? [])];
  let sellVolumes = [...input.sellVolumes];
  let sellAddresses = [...(input.sellAddresses ?? [])];
  let tradeSampleCount = 0;

  for (const row of input.tradeRows ?? []) {
    const v =
      typeof row.volumeUsd === 'number' && Number.isFinite(row.volumeUsd) && row.volumeUsd > 0
        ? row.volumeUsd
        : null;
    if (v == null) continue;
    tradeSampleCount += 1;
    if (row.side === 'SELL') {
      sellVolumes.push(v);
      sellAddresses.push(row.address ?? null);
    } else if (row.side === 'BUY') {
      buyVolumes.push(v);
      buyAddresses.push(row.address ?? null);
    }
  }

  const buy = sideStats('BUY', buyVolumes, buyAddresses);
  const sell = sideStats('SELL', sellVolumes, sellAddresses);
  const buyTotal = buy?.totalUsd ?? 0;
  const sellTotal = sell?.totalUsd ?? 0;
  const sampleVolume = buyTotal + sellTotal;
  const sampleVolumeUsd = sampleVolume > 0 ? roundNum(sampleVolume, 2) : null;
  const pctBuyVolume =
    sampleVolume > 0 ? roundPct((buyTotal / sampleVolume) * 100) : null;
  const pctSellVolume =
    sampleVolume > 0 ? roundPct((sellTotal / sampleVolume) * 100) : null;

  const parts: string[] = [
    input.window.note,
    'Figures are estimates from sampled who-bought/sold and/or DEX trade boards — not every on-chain ticket.',
  ];
  if (buy) parts.push(`Buy sample n=${buy.sampleSize}.`);
  if (sell) parts.push(`Sell sample n=${sell.sampleSize}.`);
  if (!buy && !sell && input.providerSpotVolumeUsd == null) {
    parts.push('No buy/sell samples in this window.');
  }

  return {
    buy,
    sell,
    sampleVolumeUsd,
    pctBuyVolume,
    pctSellVolume,
    providerSpotVolumeUsd:
      typeof input.providerSpotVolumeUsd === 'number' &&
      Number.isFinite(input.providerSpotVolumeUsd) &&
      input.providerSpotVolumeUsd > 0
        ? roundNum(input.providerSpotVolumeUsd, 2)
        : null,
    tradeSampleCount,
    note: parts.join(' '),
  };
}
