import { Injectable, Logger } from '@nestjs/common';

export type MarketOverviewMetrics = {
  marketCapUsd?: number;
  volume24hUsd?: number;
  btcDominancePct?: number;
  marketCapChange24hPct?: number;
  volumeChange24hPct?: number;
  btcDominanceChangePct?: number;
};

@Injectable()
export class CoinstatsService {
  private readonly logger = new Logger(CoinstatsService.name);
  private readonly baseUrl = 'https://openapiv1.coinstats.app';

  private get apiKey() {
    return process.env.COINSTATS_API_KEY?.trim() ?? '';
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  async getMarkets(): Promise<{
    provider: 'coinstats';
    raw: unknown;
    normalized: MarketOverviewMetrics | null;
  }> {
    if (!this.apiKey) {
      return { provider: 'coinstats', raw: null, normalized: null };
    }

    try {
      const response = await fetch(`${this.baseUrl}/markets`, {
        headers: { 'X-API-KEY': this.apiKey },
        signal: AbortSignal.timeout(12_000),
      });
      const raw = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        this.logger.warn(`CoinStats markets unavailable (${response.status})`);
        return { provider: 'coinstats', raw, normalized: null };
      }

      return {
        provider: 'coinstats',
        raw,
        normalized: {
          marketCapUsd: num(raw.marketCap),
          volume24hUsd: num(raw.volume),
          btcDominancePct: num(raw.btcDominance),
          marketCapChange24hPct: num(raw.marketCapChange),
          volumeChange24hPct: num(raw.volumeChange),
          btcDominanceChangePct: num(raw.btcDominanceChange),
        },
      };
    } catch (error) {
      this.logger.warn(
        `CoinStats markets error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'coinstats', raw: null, normalized: null };
    }
  }

  async getFearAndGreed(): Promise<{
    provider: 'coinstats';
    raw: unknown;
    normalized: { value: number; label: string } | null;
  }> {
    if (!this.apiKey) {
      return { provider: 'coinstats', raw: null, normalized: null };
    }

    try {
      const response = await fetch(`${this.baseUrl}/insights/fear-and-greed`, {
        headers: { 'X-API-KEY': this.apiKey },
        signal: AbortSignal.timeout(12_000),
      });
      const raw = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        return { provider: 'coinstats', raw, normalized: null };
      }

      const value = num(raw.value ?? raw.now ?? (raw.data as { value?: unknown } | undefined)?.value);
      const label = String(
        raw.classification ?? raw.value_classification ?? raw.label ?? fearLabel(value),
      );
      if (value == null) {
        return { provider: 'coinstats', raw, normalized: null };
      }
      return { provider: 'coinstats', raw, normalized: { value, label } };
    } catch {
      return { provider: 'coinstats', raw: null, normalized: null };
    }
  }
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function fearLabel(value?: number) {
  if (value == null) return 'Unknown';
  if (value >= 75) return 'Extreme Greed';
  if (value >= 55) return 'Greed';
  if (value >= 45) return 'Neutral';
  if (value >= 25) return 'Fear';
  return 'Extreme Fear';
}
