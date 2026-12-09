import { Injectable, Logger } from '@nestjs/common';

import { toLifiChainId, toLifiTokenAddress } from './lifi-chains';

export type LifiListedToken = {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
};

export type LifiQuoteParams = {
  fromChain: string;
  toChain: string;
  fromToken: string;
  toToken: string;
  fromAmount: string;
  fromAddress: string;
  toAddress?: string;
  slippageBps?: number;
};

export type LifiTransactionRequest = {
  to?: string;
  data?: string;
  value?: string;
  gasLimit?: string;
  gasPrice?: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  chainId?: number;
  from?: string;
};

export type LifiQuoteResult = {
  fromChainId: number;
  toChainId: number;
  fromAmount: string;
  toAmount: string;
  toAmountMin?: string;
  tool?: string;
  estimate?: Record<string, unknown>;
  transactionRequest?: LifiTransactionRequest;
  /** Solana / SVM serialized tx when present */
  transaction?: string;
  raw: unknown;
};

@Injectable()
export class LifiOpenApiClient {
  private readonly logger = new Logger(LifiOpenApiClient.name);

  isConfigured(): boolean {
    return Boolean(process.env.LIFI_API_KEY?.trim() || process.env.LIFI_API_BASE_URL?.trim());
  }

  /** Quotes work with or without API key; key raises rate limits. */
  canQuote(): boolean {
    return true;
  }

  private baseUrl(): string {
    return (process.env.LIFI_API_BASE_URL ?? 'https://li.quest').replace(/\/$/, '');
  }

  private headers(includeApiKey = true): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json' };
    const key = includeApiKey ? process.env.LIFI_API_KEY?.trim() : undefined;
    if (key) h['x-lifi-api-key'] = key;
    return h;
  }

  /** Invalid partner keys return 401; public endpoints still work without a key. */
  private async fetchLifi(url: string): Promise<Response> {
    let res = await fetch(url, { headers: this.headers(true) });
    if (res.status === 401 && process.env.LIFI_API_KEY?.trim()) {
      this.logger.warn('LI.FI API key rejected (401); retrying without key');
      res = await fetch(url, { headers: this.headers(false) });
    }
    return res;
  }

  private readonly tokenCache = new Map<string, { at: number; tokens: LifiListedToken[] }>();

  async listTokens(sicChain: string): Promise<LifiListedToken[]> {
    const chainId = toLifiChainId(sicChain);
    if (chainId == null) return [];
    const cached = this.tokenCache.get(sicChain.toLowerCase());
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.tokens;

    const url = `${this.baseUrl()}/v1/tokens?chains=${chainId}`;
    const res = await this.fetchLifi(url);
    const body = (await res.json().catch(() => ({}))) as {
      tokens?: Record<string, LifiListedToken[]>;
    };
    if (!res.ok) {
      this.logger.warn(`LI.FI token list failed (${res.status}) for ${sicChain}`);
      return cached?.tokens ?? [];
    }
    const rows = body.tokens?.[String(chainId)] ?? [];
    const tokens = rows
      .filter((row) => row.symbol && row.address && Number.isFinite(row.decimals))
      .slice(0, 80)
      .map((row) => ({
        address: row.address,
        symbol: row.symbol,
        name: row.name || row.symbol,
        decimals: row.decimals,
        logoURI: row.logoURI,
      }));
    this.tokenCache.set(sicChain.toLowerCase(), { at: Date.now(), tokens });
    return tokens;
  }

  async lookupToken(sicChain: string, token: string): Promise<LifiListedToken | null> {
    const chainId = toLifiChainId(sicChain);
    if (chainId == null) return null;
    const address = token.trim();
    const qs = new URLSearchParams({ chain: String(chainId), token: address });
    const res = await this.fetchLifi(`${this.baseUrl()}/v1/token?${qs}`);
    const body = (await res.json().catch(() => null)) as LifiListedToken | null;
    if (res.ok && body?.address && Number.isFinite(body.decimals)) {
      return {
        address: body.address,
        symbol: body.symbol || 'TOKEN',
        name: body.name || body.symbol || 'Token',
        decimals: body.decimals,
        logoURI: body.logoURI,
      };
    }
    if (!res.ok) {
      this.logger.warn(
        `LI.FI token lookup failed (${res.status}) for ${sicChain} ${address.slice(0, 10)}…`,
      );
    }

    // Fallback: full chain token list (UI list is capped at 80).
    const key = address.toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(key) && !/^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(address)) {
      return null;
    }
    const listUrl = `${this.baseUrl()}/v1/tokens?chains=${chainId}`;
    const listRes = await this.fetchLifi(listUrl);
    const listBody = (await listRes.json().catch(() => ({}))) as {
      tokens?: Record<string, LifiListedToken[]>;
    };
    if (!listRes.ok) return null;
    const hit = (listBody.tokens?.[String(chainId)] ?? []).find(
      (row) => row.address?.toLowerCase() === key,
    );
    if (!hit?.address || !Number.isFinite(hit.decimals)) return null;
    return {
      address: hit.address,
      symbol: hit.symbol || 'TOKEN',
      name: hit.name || hit.symbol || 'Token',
      decimals: hit.decimals,
      logoURI: hit.logoURI,
    };
  }

  async getQuote(params: LifiQuoteParams): Promise<LifiQuoteResult> {
    const fromChainId = toLifiChainId(params.fromChain);
    const toChainId = toLifiChainId(params.toChain);
    if (fromChainId == null || toChainId == null) {
      throw new Error(`Unsupported LI.FI chain: ${params.fromChain} → ${params.toChain}`);
    }

    const slippage =
      params.slippageBps != null ? Math.min(1, Math.max(0, params.slippageBps / 10_000)) : 0.01;

    const qs = new URLSearchParams({
      fromChain: String(fromChainId),
      toChain: String(toChainId),
      fromToken: toLifiTokenAddress(params.fromChain, params.fromToken),
      toToken: toLifiTokenAddress(params.toChain, params.toToken),
      fromAmount: params.fromAmount,
      fromAddress: params.fromAddress,
      toAddress: params.toAddress ?? params.fromAddress,
      slippage: String(slippage),
    });

    const url = `${this.baseUrl()}/v1/quote?${qs.toString()}`;
    let res = await fetch(url, { headers: this.headers() });
    let body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // Invalid partner keys return 401; public quotes still work without a key.
    if (res.status === 401 && process.env.LIFI_API_KEY?.trim()) {
      this.logger.warn('LI.FI API key rejected (401); retrying quote without key');
      res = await fetch(url, { headers: { Accept: 'application/json' } });
      body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    }
    if (!res.ok) {
      const msg =
        typeof body.message === 'string'
          ? body.message
          : typeof body.error === 'string'
            ? body.error
            : `LI.FI quote failed (${res.status})`;
      this.logger.warn(
        `LI.FI quote error: ${msg} · status=${res.status}` +
          ` · ${params.fromChain}→${params.toChain}` +
          ` in=${String(params.fromToken).slice(0, 8)}… out=${String(params.toToken).slice(0, 8)}…` +
          ` amt=${params.fromAmount} from=${params.fromAddress.slice(0, 6)}…`,
      );
      throw new Error(msg);
    }

    const estimate = (body.estimate as Record<string, unknown> | undefined) ?? undefined;
    const action = (body.action as Record<string, unknown> | undefined) ?? undefined;
    const txReq = body.transactionRequest as LifiTransactionRequest | undefined;
    const transaction =
      typeof body.transaction === 'string'
        ? body.transaction
        : typeof (txReq as { data?: string } | undefined)?.data === 'string' &&
            params.fromChain.toLowerCase() === 'sol'
          ? (txReq as { data: string }).data
          : undefined;

    return {
      fromChainId,
      toChainId,
      fromAmount: String(action?.fromAmount ?? params.fromAmount),
      toAmount: String(estimate?.toAmount ?? body.toAmount ?? '0'),
      toAmountMin: estimate?.toAmountMin != null ? String(estimate.toAmountMin) : undefined,
      tool: typeof body.tool === 'string' ? body.tool : undefined,
      estimate,
      transactionRequest: txReq,
      transaction,
      raw: body,
    };
  }

  async getStatus(params: {
    bridge?: string;
    fromChain: string;
    toChain: string;
    txHash: string;
  }): Promise<unknown> {
    const fromChainId = toLifiChainId(params.fromChain);
    const toChainId = toLifiChainId(params.toChain);
    if (fromChainId == null || toChainId == null) {
      throw new Error(`Unsupported LI.FI chain for status`);
    }
    const qs = new URLSearchParams({
      fromChain: String(fromChainId),
      toChain: String(toChainId),
      txHash: params.txHash,
    });
    if (params.bridge) qs.set('bridge', params.bridge);
    const url = `${this.baseUrl()}/v1/status?${qs.toString()}`;
    const res = await fetch(url, { headers: this.headers() });
    return res.json();
  }
}
