/**
 * Holder distribution / concentration stats from a ranked holder list
 * (largest first). ownershipPct values are percent-of-supply (0–100).
 */

export type HolderOwnershipRow = {
  ownershipPct?: number | null;
  balance?: number | null;
  balanceUsd?: number | null;
  label?: string | null;
  address?: string;
};

export type HolderConcentration = {
  sampleSize: number;
  holdersWithOwnershipPct: number;
  /** Cumulative supply % for top N (dynamic list). */
  topN: Array<{ n: number; ownershipPctSum: number; holdersCounted: number }>;
  /**
   * Among the ranked *sample*, the richest P% of those rows control this much supply.
   * Prefer `populationPercentiles` when totalHolders is known and coverage is enough.
   */
  cohortByHolderShare: Array<{
    holderPercentile: number;
    holdersInCohort: number;
    ownershipPctSum: number;
    basis: 'sample';
  }>;
  /**
   * True population percentiles when we know totalHolders and have enough top rows
   * (holdersNeeded = ceil(p/100 * totalHolders) ≤ sample with ownership %).
   */
  populationPercentiles: Array<{
    holderPercentile: number;
    holdersNeeded: number;
    holdersInCohort: number;
    ownershipPctSum: number;
    covered: boolean;
    basis: 'population';
    note?: string;
  }>;
  totalOwnershipPctInSample: number | null;
  meanHoldingPctOfSupply: number | null;
  meanHoldingTokens: number | null;
  meanHoldingUsd: number | null;
  totalHolders: number | null;
  circulatingSupply: number | null;
  note: string;
};

export type BuyFlowStats = {
  side: 'BUY' | 'SELL';
  lookbackDays: number;
  sampleSize: number;
  meanUsd: number | null;
  medianUsd: number | null;
  totalUsd: number | null;
  minUsd: number | null;
  maxUsd: number | null;
  note: string;
};

function roundPct(n: number) {
  return Math.round(n * 1000) / 1000;
}

function roundNum(n: number, digits = 4) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function median(sortedAsc: number[]) {
  if (!sortedAsc.length) return null;
  const mid = Math.floor(sortedAsc.length / 2);
  if (sortedAsc.length % 2 === 0) {
    return (sortedAsc[mid - 1]! + sortedAsc[mid]!) / 2;
  }
  return sortedAsc[mid]!;
}

const DEFAULT_TOP_NS = [1, 5, 10, 20, 25, 50, 100];
const DEFAULT_PERCENTILES = [1, 5, 10, 16, 25, 50];

export function buildHolderConcentration(
  holders: HolderOwnershipRow[],
  opts?: {
    totalHolders?: number | null;
    circulatingSupply?: number | null;
    percentiles?: number[];
    topNs?: number[];
  },
): HolderConcentration | null {
  if (!holders.length) return null;

  const totalHolders =
    typeof opts?.totalHolders === 'number' && opts.totalHolders > 0
      ? Math.floor(opts.totalHolders)
      : null;
  const circulatingSupply =
    typeof opts?.circulatingSupply === 'number' && opts.circulatingSupply > 0
      ? opts.circulatingSupply
      : null;

  const withPct = holders
    .map((h) =>
      typeof h.ownershipPct === 'number' && Number.isFinite(h.ownershipPct) ? h.ownershipPct : null,
    )
    .filter((n): n is number => n != null && n >= 0);

  const balances = holders
    .map((h) => (typeof h.balance === 'number' && Number.isFinite(h.balance) ? h.balance : null))
    .filter((n): n is number => n != null && n >= 0);
  const usdBalances = holders
    .map((h) =>
      typeof h.balanceUsd === 'number' && Number.isFinite(h.balanceUsd) ? h.balanceUsd : null,
    )
    .filter((n): n is number => n != null && n >= 0);

  const meanHoldingTokens =
    circulatingSupply != null && totalHolders != null
      ? roundNum(circulatingSupply / totalHolders, 6)
      : balances.length
        ? roundNum(balances.reduce((a, b) => a + b, 0) / balances.length, 6)
        : null;

  const meanHoldingUsd =
    usdBalances.length > 0
      ? roundNum(usdBalances.reduce((a, b) => a + b, 0) / usdBalances.length, 2)
      : null;

  const meanHoldingPctOfSupply =
    totalHolders != null && totalHolders > 0 ? roundPct(100 / totalHolders) : null;

  if (!withPct.length) {
    return {
      sampleSize: holders.length,
      holdersWithOwnershipPct: 0,
      topN: [],
      cohortByHolderShare: [],
      populationPercentiles: [],
      totalOwnershipPctInSample: null,
      meanHoldingPctOfSupply,
      meanHoldingTokens,
      meanHoldingUsd,
      totalHolders,
      circulatingSupply,
      note:
        'Holder rows lack ownership percentages; concentration percentiles limited. Mean holding may still be available from supply ÷ total holders.',
    };
  }

  const ranked = [...withPct].sort((a, b) => b - a);
  const sampleSize = ranked.length;
  const topNs = (opts?.topNs ?? DEFAULT_TOP_NS).filter((n) => n >= 1);
  const percentiles = (opts?.percentiles ?? DEFAULT_PERCENTILES).filter((p) => p > 0 && p <= 100);

  const sumFirst = (n: number) => {
    const slice = ranked.slice(0, Math.min(n, sampleSize));
    return {
      n: Math.min(n, sampleSize),
      ownershipPctSum: roundPct(slice.reduce((a, b) => a + b, 0)),
      holdersCounted: slice.length,
    };
  };

  const topN = topNs.map(sumFirst).filter((row) => row.holdersCounted > 0);

  const cohortByHolderShare = percentiles.map((holderPercentile) => {
    const holdersInCohort = Math.max(1, Math.ceil((holderPercentile / 100) * sampleSize));
    const ownershipPctSum = roundPct(
      ranked.slice(0, holdersInCohort).reduce((a, b) => a + b, 0),
    );
    return {
      holderPercentile,
      holdersInCohort,
      ownershipPctSum,
      basis: 'sample' as const,
    };
  });

  const populationPercentiles = percentiles.map((holderPercentile) => {
    if (!totalHolders) {
      return {
        holderPercentile,
        holdersNeeded: 0,
        holdersInCohort: 0,
        ownershipPctSum: 0,
        covered: false,
        basis: 'population' as const,
        note: 'totalHolders unknown — cannot compute true population percentile.',
      };
    }
    const holdersNeeded = Math.max(1, Math.ceil((holderPercentile / 100) * totalHolders));
    if (holdersNeeded > sampleSize) {
      return {
        holderPercentile,
        holdersNeeded,
        holdersInCohort: sampleSize,
        ownershipPctSum: roundPct(ranked.reduce((a, b) => a + b, 0)),
        covered: false,
        basis: 'population' as const,
        note: `Need top ${holdersNeeded} holders; only have ${sampleSize}. Partial lower-bound from available sample.`,
      };
    }
    return {
      holderPercentile,
      holdersNeeded,
      holdersInCohort: holdersNeeded,
      ownershipPctSum: roundPct(ranked.slice(0, holdersNeeded).reduce((a, b) => a + b, 0)),
      covered: true,
      basis: 'population' as const,
    };
  });

  const totalOwnershipPctInSample = roundPct(ranked.reduce((a, b) => a + b, 0));
  const coverage =
    totalHolders && totalHolders > sampleSize
      ? ` Based on the top ${sampleSize} of ~${totalHolders} holders.`
      : ` Based on the top ${sampleSize} ranked holders returned.`;

  return {
    sampleSize,
    holdersWithOwnershipPct: sampleSize,
    topN,
    cohortByHolderShare,
    populationPercentiles,
    totalOwnershipPctInSample,
    meanHoldingPctOfSupply,
    meanHoldingTokens,
    meanHoldingUsd,
    totalHolders,
    circulatingSupply,
    note:
      `Use populationPercentiles when covered=true for "top X% of holders". ` +
      `cohortByHolderShare is only relative to this ranked sample.` +
      coverage +
      ' Never invent figures beyond these fields.',
  };
}

export function buildBuyFlowStats(
  volumesUsd: number[],
  opts: { side: 'BUY' | 'SELL'; lookbackDays: number },
): BuyFlowStats {
  const clean = volumesUsd.filter((n) => Number.isFinite(n) && n > 0);
  if (!clean.length) {
    return {
      side: opts.side,
      lookbackDays: opts.lookbackDays,
      sampleSize: 0,
      meanUsd: null,
      medianUsd: null,
      totalUsd: null,
      minUsd: null,
      maxUsd: null,
      note: `No ${opts.side.toLowerCase()} volume samples in the last ${opts.lookbackDays}d window.`,
    };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const total = clean.reduce((a, b) => a + b, 0);
  return {
    side: opts.side,
    lookbackDays: opts.lookbackDays,
    sampleSize: clean.length,
    meanUsd: roundNum(total / clean.length, 2),
    medianUsd: roundNum(median(sorted)!, 2),
    totalUsd: roundNum(total, 2),
    minUsd: roundNum(sorted[0]!, 2),
    maxUsd: roundNum(sorted[sorted.length - 1]!, 2),
    note: `Among ${clean.length} sampled ${opts.side === 'BUY' ? 'buyers' : 'sellers'} in the last ${opts.lookbackDays}d (provider board, not every on-chain ticket).`,
  };
}
