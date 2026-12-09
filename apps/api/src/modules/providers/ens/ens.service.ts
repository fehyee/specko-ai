import { Injectable, Logger } from '@nestjs/common';

export type EnsProfile = {
  name?: string;
  displayName?: string;
  avatarUrl?: string;
  address?: string;
};

@Injectable()
export class EnsService {
  private readonly logger = new Logger(EnsService.name);
  private readonly cache = new Map<string, { at: number; value: EnsProfile | null }>();
  private readonly ttlMs = 30 * 60_000;

  private async resolveKey(key: string): Promise<{
    provider: 'ens';
    normalized: EnsProfile | null;
  }> {
    const normalizedKey = key.trim().toLowerCase();
    const cached = this.cache.get(normalizedKey);
    if (cached && Date.now() - cached.at < this.ttlMs) {
      return { provider: 'ens', normalized: cached.value };
    }

    try {
      const response = await fetch(
        `https://api.ensideas.com/ens/resolve/${encodeURIComponent(normalizedKey)}`,
        {
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!response.ok) {
        this.cache.set(normalizedKey, { at: Date.now(), value: null });
        return { provider: 'ens', normalized: null };
      }

      const raw = (await response.json()) as {
        name?: string;
        displayName?: string;
        avatar?: string;
        address?: string;
      };

      const hasName = Boolean(raw.name);
      const hasAddress = Boolean(raw.address && /^0x[a-fA-F0-9]{40}$/.test(raw.address));
      const normalized: EnsProfile | null =
        hasName || hasAddress
          ? {
              name: raw.name,
              displayName: raw.displayName || raw.name,
              avatarUrl: raw.avatar,
              address: hasAddress ? raw.address : undefined,
            }
          : null;

      this.cache.set(normalizedKey, { at: Date.now(), value: normalized });
      return { provider: 'ens', normalized };
    } catch (error) {
      this.logger.warn(`ENS resolve failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return { provider: 'ens', normalized: null };
    }
  }

  /** Reverse lookup: 0x… → ENS name */
  async resolveAddress(address: string) {
    return this.resolveKey(address);
  }

  /** Forward lookup: vitalik.eth → 0x… */
  async resolveName(name: string) {
    return this.resolveKey(name);
  }
}
