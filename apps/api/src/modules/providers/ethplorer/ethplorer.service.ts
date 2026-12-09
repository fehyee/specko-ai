import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class EthplorerService {
  private readonly logger = new Logger(EthplorerService.name);
  private readonly cache = new Map<string, { at: number; count: number }>();
  private readonly ttlMs = 10 * 60_000;

  private get apiKey() {
    return process.env.ETHPLORER_API_KEY?.trim() || 'freekey';
  }

  async getTokenHoldingCount(address: string): Promise<{
    provider: 'ethplorer';
    count: number | null;
  }> {
    const key = address.toLowerCase();
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < this.ttlMs) {
      return { provider: 'ethplorer', count: cached.count };
    }

    try {
      const response = await fetch(
        `https://api.ethplorer.io/getAddressInfo/${address}?apiKey=${encodeURIComponent(this.apiKey)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (!response.ok) {
        this.logger.warn(`Ethplorer failed: ${response.status}`);
        return { provider: 'ethplorer', count: null };
      }

      const raw = (await response.json()) as {
        tokens?: Array<{ tokenInfo?: { address?: string }; rawBalance?: string }>;
        error?: { message?: string };
      };

      if (raw.error) {
        this.logger.warn(`Ethplorer error: ${raw.error.message ?? 'unknown'}`);
        return { provider: 'ethplorer', count: null };
      }

      const count = (raw.tokens ?? []).filter((row) => {
        const bal = row.rawBalance ? Number(row.rawBalance) : 0;
        return Number.isFinite(bal) && bal > 0;
      }).length;

      this.cache.set(key, { at: Date.now(), count });
      return { provider: 'ethplorer', count };
    } catch (error) {
      this.logger.warn(
        `Ethplorer error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'ethplorer', count: null };
    }
  }

  async getTopTokenHolders(
    tokenAddress: string,
    limit = 10,
  ): Promise<{
    provider: 'ethplorer';
    ok: boolean;
    error?: string;
    raw: unknown;
    normalized: Array<{ address: string; balance: number | null; ownershipPct: number | null }>;
  }> {
    const capped = Math.min(Math.max(limit, 1), 100);
    try {
      const response = await fetch(
        `https://api.ethplorer.io/getTopTokenHolders/${encodeURIComponent(tokenAddress)}?apiKey=${encodeURIComponent(this.apiKey)}&limit=${capped}`,
        { signal: AbortSignal.timeout(12_000) },
      );
      const raw = (await response.json()) as {
        holders?: Array<{
          address?: string;
          balance?: number;
          share?: number;
          rawBalance?: string;
        }>;
        error?: { message?: string };
      };

      if (!response.ok || raw.error) {
        const message = raw.error?.message ?? `HTTP ${response.status}`;
        this.logger.warn(`Ethplorer top holders failed: ${message}`);
        return { provider: 'ethplorer', ok: false, error: message, raw, normalized: [] };
      }

      const normalized = (raw.holders ?? [])
        .map((row) => ({
          address: row.address?.trim() ?? '',
          balance: typeof row.balance === 'number' ? row.balance : null,
          ownershipPct: typeof row.share === 'number' ? row.share : null,
        }))
        .filter((row) => row.address);

      return { provider: 'ethplorer', ok: true, raw, normalized };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Ethplorer top holders error: ${message}`);
      return { provider: 'ethplorer', ok: false, error: message, raw: null, normalized: [] };
    }
  }
}
