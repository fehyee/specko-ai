function apiBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (raw === undefined) return 'http://localhost:4000';
  return raw.replace(/\/$/, '');
}

function apiHeaders(extra?: HeadersInit): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': '1',
    ...extra,
  };
}

export type MarketOverviewPayload = {
  marketCapUsd?: number;
  volume24hUsd?: number;
  btcDominancePct?: number;
  marketCapChange24hPct?: number;
  volumeChange24hPct?: number;
  btcDominanceChangePct?: number;
  fearGreed?: { value: number; label: string };
  fetchedAt: string;
  degraded?: boolean;
};

export async function fetchMarketOverview(): Promise<MarketOverviewPayload> {
  const response = await fetch(`${apiBaseUrl()}/api/v1/market/overview`, {
    headers: apiHeaders(),
  });
  if (!response.ok) throw new Error(`Market overview failed (${response.status})`);
  const json = (await response.json()) as { success: boolean; data: MarketOverviewPayload };
  return json.data;
}

export function formatUsdTrillions(value?: number) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${value.toFixed(0)}`;
}

export function formatPct(value?: number, digits = 2) {
  if (value == null || !Number.isFinite(value)) return null;
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}
