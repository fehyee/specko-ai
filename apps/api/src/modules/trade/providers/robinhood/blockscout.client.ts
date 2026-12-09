import { Injectable, Logger } from '@nestjs/common';

export type BlockscoutTokenTransfer = {
  transactionHash: string;
  timestamp: string;
  blockNumber: number;
  from: string;
  to: string;
  tokenAddress: string;
  tokenSymbol?: string;
  value: string;
  decimals?: number;
};

@Injectable()
export class RobinhoodBlockscoutClient {
  private readonly logger = new Logger(RobinhoodBlockscoutClient.name);

  baseUrl(): string {
    return (
      process.env.ROBINHOOD_BLOCKSCOUT_API_URL?.trim() ||
      'https://robinhoodchain.blockscout.com'
    ).replace(/\/$/, '');
  }

  /**
   * Recent ERC-20 transfers involving `address` (incoming + outgoing).
   * Blockscout v2 pages newest-first.
   */
  async listTokenTransfers(
    address: string,
    opts?: { maxPages?: number },
  ): Promise<BlockscoutTokenTransfer[]> {
    const maxPages = opts?.maxPages ?? 2;
    const out: BlockscoutTokenTransfer[] = [];
    let nextQs: string | null = `?type=ERC-20`;

    for (let page = 0; page < maxPages && nextQs; page += 1) {
      const url = `${this.baseUrl()}/api/v2/addresses/${address}/token-transfers${nextQs}`;
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          this.logger.warn(`Blockscout ${res.status} for ${address.slice(0, 10)}…`);
          break;
        }
        const body = (await res.json()) as {
          items?: Array<Record<string, unknown>>;
          next_page_params?: Record<string, unknown> | null;
        };
        for (const item of body.items ?? []) {
          const mapped = this.mapTransfer(item);
          if (mapped) out.push(mapped);
        }
        const next = body.next_page_params;
        if (!next || typeof next !== 'object') {
          nextQs = null;
        } else {
          const qs = new URLSearchParams({ type: 'ERC-20' });
          for (const [k, v] of Object.entries(next)) {
            if (v != null) qs.set(k, String(v));
          }
          nextQs = `?${qs.toString()}`;
        }
      } catch (err) {
        this.logger.warn(
          `Blockscout fetch failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        break;
      }
    }

    return out;
  }

  /** Incoming non-cash ERC-20 transfers after `since` → treat as buys. */
  async detectBuysSince(
    targetWallet: string,
    since: Date,
    isCashToken: (tokenAddress: string) => boolean,
  ): Promise<Array<{ tokenMint: string; txHash: string; at: Date }>> {
    const transfers = await this.listTokenTransfers(targetWallet);
    const target = targetWallet.toLowerCase();
    const buys: Array<{ tokenMint: string; txHash: string; at: Date }> = [];
    const seen = new Set<string>();

    for (const t of transfers) {
      const at = new Date(t.timestamp);
      if (!(at.getTime() > since.getTime())) continue;
      if (t.to.toLowerCase() !== target) continue;
      if (isCashToken(t.tokenAddress)) continue;
      const key = `${t.transactionHash}:${t.tokenAddress}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      buys.push({
        tokenMint: t.tokenAddress,
        txHash: t.transactionHash,
        at,
      });
    }

    // Oldest first for mirror order
    buys.sort((a, b) => a.at.getTime() - b.at.getTime());
    return buys;
  }

  private mapTransfer(item: Record<string, unknown>): BlockscoutTokenTransfer | null {
    const from = (item.from as { hash?: string } | undefined)?.hash;
    const to = (item.to as { hash?: string } | undefined)?.hash;
    const token = item.token as
      | { address_hash?: string; address?: string; symbol?: string; decimals?: string }
      | undefined;
    const total = item.total as { value?: string; decimals?: string } | undefined;
    const tokenAddress = token?.address_hash || token?.address;
    const tx = String(item.transaction_hash ?? '');
    const ts = String(item.timestamp ?? '');
    if (!from || !to || !tokenAddress || !tx || !ts) return null;
    return {
      transactionHash: tx,
      timestamp: ts,
      blockNumber: Number(item.block_number ?? 0),
      from,
      to,
      tokenAddress,
      tokenSymbol: token?.symbol,
      value: String(total?.value ?? '0'),
      decimals: total?.decimals != null ? Number(total.decimals) : undefined,
    };
  }
}
