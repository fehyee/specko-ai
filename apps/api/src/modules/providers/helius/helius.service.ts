import { Injectable, Logger } from '@nestjs/common';

export interface NormalizedWalletBalance {
  address: string;
  chain: 'solana';
  nativeBalance: number;
  nativeSymbol: 'SOL';
  lamports: number;
  source: string;
}

@Injectable()
export class HeliusService {
  private readonly logger = new Logger(HeliusService.name);

  private get apiKey() {
    return process.env.HELIUS_API_KEY ?? '';
  }

  async getWalletBalances(address: string): Promise<{
    provider: 'helius';
    raw: unknown;
    normalized: NormalizedWalletBalance;
  }> {
    const endpoints = [
      this.apiKey ? `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}` : null,
      this.apiKey ? `https://rpc.helius.xyz/?api-key=${this.apiKey}` : null,
      'https://api.mainnet-beta.solana.com',
    ].filter((value): value is string => Boolean(value));

    let lastError: Error | null = null;

    for (const endpoint of endpoints) {
      try {
        const raw = await this.rpcGetBalance(endpoint, address);
        const lamports = raw.result?.value ?? 0;
        return {
          provider: 'helius',
          raw,
          normalized: {
            address,
            chain: 'solana',
            nativeBalance: lamports / 1e9,
            nativeSymbol: 'SOL',
            lamports,
            source: endpoint.includes('helius') ? 'helius-rpc' : 'solana-public-rpc',
          },
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown RPC error');
        this.logger.warn(`RPC failed for ${endpoint}: ${lastError.message}`);
      }
    }

    throw lastError ?? new Error('All Solana RPC endpoints failed');
  }

  async getTokenAccountCount(address: string): Promise<{
    provider: 'helius';
    count: number;
    raw: unknown;
  }> {
    const endpoint = this.apiKey
      ? `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`
      : 'https://api.mainnet-beta.solana.com';

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [
          address,
          { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
          { encoding: 'jsonParsed' },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const raw = (await response.json()) as {
      result?: { value?: unknown[] };
      error?: { message?: string };
    };

    if (raw.error) {
      throw new Error(raw.error.message ?? 'getTokenAccountsByOwner failed');
    }

    return {
      provider: 'helius',
      count: raw.result?.value?.length ?? 0,
      raw,
    };
  }

  async getMintInfo(address: string): Promise<{
    isMint: boolean;
    name?: string;
    symbol?: string;
    decimals?: number;
    raw: unknown;
  }> {
    const endpoint = this.apiKey
      ? `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`
      : 'https://api.mainnet-beta.solana.com';

    // getTokenSupply succeeds only for mint accounts
    const supplyResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenSupply',
        params: [address],
      }),
    });

    if (!supplyResponse.ok) {
      throw new Error(`HTTP ${supplyResponse.status}`);
    }

    const supplyJson = (await supplyResponse.json()) as {
      result?: { value?: { decimals?: number; uiAmountString?: string } };
      error?: { message?: string; code?: number };
    };

    if (supplyJson.error || !supplyJson.result?.value) {
      return { isMint: false, raw: supplyJson };
    }

    let name: string | undefined;
    let symbol: string | undefined;

    // Best-effort DAS metadata when Helius key is present
    if (this.apiKey) {
      try {
        const assetResponse = await fetch(`https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getAsset',
            params: { id: address },
          }),
        });
        if (assetResponse.ok) {
          const assetJson = (await assetResponse.json()) as {
            result?: {
              content?: { metadata?: { name?: string; symbol?: string } };
              token_info?: { symbol?: string };
            };
          };
          name = assetJson.result?.content?.metadata?.name;
          symbol =
            assetJson.result?.content?.metadata?.symbol || assetJson.result?.token_info?.symbol;
        }
      } catch (error) {
        this.logger.warn(
          `getAsset failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }

    return {
      isMint: true,
      name,
      symbol,
      decimals: supplyJson.result.value.decimals,
      raw: supplyJson,
    };
  }

  /**
   * SPL + Token-2022 accounts for an owner (jsonParsed). Skips zero balances.
   * Does not include native SOL — use getWalletBalances for that.
   */
  async getParsedSplBalances(owner: string): Promise<
    Array<{
      mint: string;
      uiAmount: number;
      amount: string;
      decimals: number;
    }>
  > {
    const programs = [
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
    ];
    const byMint = new Map<
      string,
      { mint: string; uiAmount: number; amount: string; decimals: number }
    >();
    for (const programId of programs) {
      try {
        const rows = await this.tokenAccountsByOwner(owner, programId);
        for (const row of rows) byMint.set(row.mint, row);
      } catch (err) {
        this.logger.warn(
          `getTokenAccountsByOwner ${programId.slice(0, 8)}…: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    return [...byMint.values()];
  }

  /** DAS fungible tokens (metadata + optional price). Best-effort; empty if no Helius key. */
  async getFungibleAssetMeta(owner: string): Promise<
    Array<{
      mint: string;
      symbol?: string;
      name?: string;
      logo?: string;
      decimals?: number;
      uiAmount?: number;
      priceUsd?: number;
    }>
  > {
    if (!this.apiKey) return [];
    try {
      const endpoint = `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`;
      const out: Array<{
        mint: string;
        symbol?: string;
        name?: string;
        logo?: string;
        decimals?: number;
        uiAmount?: number;
        priceUsd?: number;
      }> = [];
      const seen = new Set<string>();

      for (const tokenType of ['fungible', 'fungibleAsset'] as const) {
        for (let page = 1; page <= 8; page += 1) {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: page,
              method: 'searchAssets',
              params: {
                ownerAddress: owner,
                tokenType,
                page,
                limit: 1000,
              },
            }),
            signal: AbortSignal.timeout(12_000),
          });
          if (!response.ok) break;
          const json = (await response.json()) as {
            result?: {
              items?: Array<{
                id?: string;
                content?: {
                  metadata?: { name?: string; symbol?: string };
                  links?: { image?: string };
                  files?: Array<{ uri?: string }>;
                };
                token_info?: {
                  symbol?: string;
                  decimals?: number;
                  balance?: number | string;
                  price_info?: { price_per_token?: number };
                };
              }>;
            };
            error?: { message?: string };
          };
          if (json.error) {
            this.logger.warn(`searchAssets ${tokenType} failed: ${json.error.message ?? 'error'}`);
            break;
          }
          const items = json.result?.items ?? [];
          for (const item of items) {
            const mint = item.id;
            if (!mint || seen.has(mint)) continue;
            seen.add(mint);
            const info = item.token_info;
            const decimals = info?.decimals;
            let uiAmount: number | undefined;
            if (info?.balance != null && decimals != null) {
              const raw = String(info.balance);
              const n = Number(raw);
              uiAmount = Number.isFinite(n) ? n / 10 ** decimals : undefined;
            }
            out.push({
              mint,
              symbol: info?.symbol || item.content?.metadata?.symbol,
              name: item.content?.metadata?.name,
              logo: item.content?.links?.image || item.content?.files?.[0]?.uri,
              decimals,
              uiAmount,
              priceUsd: info?.price_info?.price_per_token,
            });
          }
          if (items.length < 1000) break;
        }
      }

      return out;
    } catch (err) {
      this.logger.warn(
        `getFungibleAssetMeta failed: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return [];
    }
  }

  private async tokenAccountsByOwner(
    owner: string,
    programId: string,
  ): Promise<Array<{ mint: string; uiAmount: number; amount: string; decimals: number }>> {
    const endpoint = this.apiKey
      ? `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`
      : 'https://api.mainnet-beta.solana.com';

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [owner, { programId }, { encoding: 'jsonParsed' }],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const raw = (await response.json()) as {
      result?: {
        value?: Array<{
          account?: {
            data?: {
              parsed?: {
                info?: {
                  mint?: string;
                  tokenAmount?: {
                    uiAmount?: number | null;
                    amount?: string;
                    decimals?: number;
                  };
                };
              };
            };
          };
        }>;
      };
      error?: { message?: string };
    };

    if (raw.error) {
      throw new Error(raw.error.message ?? 'getTokenAccountsByOwner failed');
    }

    const out: Array<{ mint: string; uiAmount: number; amount: string; decimals: number }> = [];
    for (const row of raw.result?.value ?? []) {
      const info = row.account?.data?.parsed?.info;
      const mint = info?.mint;
      const ta = info?.tokenAmount;
      if (!mint || !ta) continue;
      const ui =
        typeof ta.uiAmount === 'number'
          ? ta.uiAmount
          : ta.amount && ta.decimals != null
            ? Number(ta.amount) / 10 ** ta.decimals
            : 0;
      if (!Number.isFinite(ui) || ui <= 0) continue;
      out.push({
        mint,
        uiAmount: ui,
        amount: ta.amount ?? String(ui),
        decimals: ta.decimals ?? 0,
      });
    }
    return out;
  }

  async getRecentSignatures(
    address: string,
    opts?: { limit?: number },
  ): Promise<Array<{ signature: string; blockTime: number | null }>> {
    const endpoint = this.apiKey
      ? `https://mainnet.helius-rpc.com/?api-key=${this.apiKey}`
      : 'https://api.mainnet-beta.solana.com';

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getSignaturesForAddress',
        params: [address, { limit: opts?.limit ?? 15 }],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = (await response.json()) as {
      result?: Array<{ signature?: string; blockTime?: number | null; err?: unknown }>;
      error?: { message?: string };
    };
    if (raw.error) throw new Error(raw.error.message ?? 'getSignaturesForAddress failed');
    return (raw.result ?? [])
      .filter((r) => r.signature && !r.err)
      .map((r) => ({
        signature: r.signature!,
        blockTime: r.blockTime ?? null,
      }));
  }

  /**
   * Best-effort: detect if a tx looks like the wallet bought an SPL token with SOL.
   */
  async getParsedSwapHint(
    signature: string,
    owner: string,
  ): Promise<{ side: 'buy' | 'sell'; tokenMint: string } | null> {
    if (!this.apiKey) return null;
    try {
      const response = await fetch(`https://api.helius.xyz/v0/transactions/?api-key=${this.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactions: [signature] }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) return null;
      const rows = (await response.json()) as Array<{
        type?: string;
        source?: string;
        tokenTransfers?: Array<{
          mint?: string;
          fromUserAccount?: string;
          toUserAccount?: string;
          tokenAmount?: number;
        }>;
        nativeTransfers?: Array<{
          fromUserAccount?: string;
          toUserAccount?: string;
          amount?: number;
        }>;
      }>;
      const tx = rows[0];
      if (!tx) return null;
      const SOL_MINT = 'So11111111111111111111111111111111111111112';
      const incoming = (tx.tokenTransfers ?? []).filter(
        (t) => t.toUserAccount === owner && t.mint && t.mint !== SOL_MINT,
      );
      const spentSol = (tx.nativeTransfers ?? []).some(
        (n) => n.fromUserAccount === owner && (n.amount ?? 0) > 0,
      );
      if (incoming.length > 0 && spentSol) {
        return { side: 'buy', tokenMint: incoming[0]!.mint! };
      }
      const outgoing = (tx.tokenTransfers ?? []).filter(
        (t) => t.fromUserAccount === owner && t.mint && t.mint !== SOL_MINT,
      );
      if (outgoing.length > 0) {
        return { side: 'sell', tokenMint: outgoing[0]!.mint! };
      }
      return null;
    } catch (err) {
      this.logger.warn(
        `getParsedSwapHint failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async rpcGetBalance(endpoint: string, address: string) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getBalance',
        params: [address],
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const raw = (await response.json()) as {
      result?: { value: number };
      error?: { message: string };
    };

    if (raw.error) {
      throw new Error(raw.error.message);
    }

    return raw;
  }
}
