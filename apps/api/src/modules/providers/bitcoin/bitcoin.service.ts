import { Injectable, Logger } from '@nestjs/common';

export type BitcoinAddressSnapshot = {
  balanceBtc: number;
  fundedSats: number;
  spentSats: number;
  txCount: number;
};

@Injectable()
export class BitcoinService {
  private readonly logger = new Logger(BitcoinService.name);

  async getAddress(address: string): Promise<{
    provider: 'blockstream';
    raw: unknown;
    normalized: BitcoinAddressSnapshot | null;
  }> {
    try {
      const response = await fetch(`https://blockstream.info/api/address/${address}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.logger.warn(`Blockstream address failed: ${response.status}`);
        return { provider: 'blockstream', raw: null, normalized: null };
      }

      const raw = (await response.json()) as {
        chain_stats?: {
          funded_txo_sum?: number;
          spent_txo_sum?: number;
          tx_count?: number;
        };
        mempool_stats?: {
          funded_txo_sum?: number;
          spent_txo_sum?: number;
          tx_count?: number;
        };
      };

      const funded =
        (raw.chain_stats?.funded_txo_sum ?? 0) + (raw.mempool_stats?.funded_txo_sum ?? 0);
      const spent =
        (raw.chain_stats?.spent_txo_sum ?? 0) + (raw.mempool_stats?.spent_txo_sum ?? 0);
      const txCount =
        (raw.chain_stats?.tx_count ?? 0) + (raw.mempool_stats?.tx_count ?? 0);
      const sats = Math.max(0, funded - spent);

      return {
        provider: 'blockstream',
        raw,
        normalized: {
          balanceBtc: sats / 1e8,
          fundedSats: funded,
          spentSats: spent,
          txCount,
        },
      };
    } catch (error) {
      this.logger.warn(
        `Blockstream error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return { provider: 'blockstream', raw: null, normalized: null };
    }
  }
}
