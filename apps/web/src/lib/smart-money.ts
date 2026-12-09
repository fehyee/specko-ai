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

export type SmartMoneySignal = {
  rank: number;
  symbol: string;
  address: string;
  chainId: string;
  change24hPct?: number;
  valueUsd?: number;
  holdersCount?: number;
  marketCapUsd?: number;
  sectors?: string[];
};

export type SmartMoneyPayload = {
  title: string;
  subtitle: string;
  signalCount: number;
  accumulatingCount: number;
  items: SmartMoneySignal[];
  series: number[];
  fetchedAt: string;
  degraded?: boolean;
};

export async function fetchSmartMoney(): Promise<SmartMoneyPayload> {
  const response = await fetch(`${apiBaseUrl()}/api/v1/market/smart-money`, {
    headers: apiHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Smart money failed (${response.status})`);
  }
  const json = (await response.json()) as { success: boolean; data: SmartMoneyPayload };
  return json.data;
}
