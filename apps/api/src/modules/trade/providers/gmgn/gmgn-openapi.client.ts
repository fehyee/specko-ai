import { Injectable, Logger } from '@nestjs/common';

import {
  buildGmgnAuthQuery,
  buildGmgnMessage,
  detectGmgnAlgorithm,
  normalizeGmgnPrivateKey,
  signGmgnMessage,
} from './gmgn-signer';
import type {
  GmgnApiResponse,
  GmgnGasPriceData,
  GmgnQuoteData,
  GmgnStrategyOrderData,
  GmgnSwapData,
  GmgnUserInfoData,
  GmgnWalletHoldingsData,
} from './gmgn-openapi.types';

type QueryValue = string | number | string[] | undefined;

export class GmgnOpenApiError extends Error {
  constructor(
    readonly method: string,
    readonly path: string,
    readonly status: number,
    readonly apiCode?: number,
    readonly apiError?: string,
    readonly apiMessage?: string,
  ) {
    super(
      [
        `${method} ${path} failed: HTTP ${status}`,
        apiCode != null ? `code=${apiCode}` : null,
        apiError ? `error=${apiError}` : null,
        apiMessage ? `message=${apiMessage}` : null,
      ]
        .filter(Boolean)
        .join(' '),
    );
    this.name = 'GmgnOpenApiError';
  }
}

@Injectable()
export class GmgnOpenApiClient {
  private readonly logger = new Logger(GmgnOpenApiClient.name);
  private readonly host: string;
  private readonly apiKey?: string;
  private readonly privateKeyPem?: string;
  private readonly algorithm?: ReturnType<typeof detectGmgnAlgorithm>;

  constructor() {
    this.host = (process.env.GMGN_API_HOST || 'https://openapi.gmgn.ai').replace(/\/$/, '');
    const apiKey = process.env.GMGN_API_KEY?.trim();
    const privateKeyRaw = process.env.GMGN_PRIVATE_KEY?.trim();
    if (apiKey) this.apiKey = apiKey;
    if (privateKeyRaw) {
      this.privateKeyPem = normalizeGmgnPrivateKey(privateKeyRaw);
      this.algorithm = detectGmgnAlgorithm(this.privateKeyPem);
    }
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  canSign() {
    return Boolean(this.apiKey && this.privateKeyPem && this.algorithm);
  }

  async getUserInfo() {
    return this.authExistRequest<GmgnUserInfoData>('GET', '/v1/user/info', {});
  }

  async quoteOrder(params: {
    chain: string;
    from_address: string;
    input_token: string;
    output_token: string;
    input_amount: string;
    slippage: number;
  }) {
    return this.authExistRequest<GmgnQuoteData>('GET', '/v1/trade/quote', params);
  }

  async swap(body: Record<string, unknown>) {
    return this.authSignedRequest<GmgnSwapData>('POST', '/v1/trade/swap', {}, body);
  }

  async queryOrder(orderId: string, chain: string) {
    return this.authSignedRequest<GmgnSwapData>(
      'GET',
      '/v1/trade/query_order',
      { order_id: orderId, chain },
      null,
    );
  }

  async getGasPrice(chain: string) {
    return this.authExistRequest<GmgnGasPriceData>('GET', '/v1/trade/gas_price', { chain });
  }

  async getWalletHoldings(chain: string, walletAddress: string) {
    return this.authSignedRequest<GmgnWalletHoldingsData>(
      'GET',
      '/v1/user/wallet_holdings',
      { chain, wallet_address: walletAddress },
      null,
    );
  }

  async getStrategyOrders(chain: string, extra: Record<string, QueryValue> = {}) {
    return this.authSignedRequest<GmgnStrategyOrderData>(
      'GET',
      '/v1/trade/strategy/orders',
      { chain, ...extra },
      null,
    );
  }

  async createStrategyOrder(body: Record<string, unknown>) {
    return this.authSignedRequest<Record<string, unknown>>(
      'POST',
      '/v1/trade/strategy/create',
      {},
      body,
    );
  }

  async cancelStrategyOrder(body: Record<string, unknown>) {
    return this.authSignedRequest<Record<string, unknown>>(
      'POST',
      '/v1/trade/strategy/cancel',
      {},
      body,
    );
  }

  private buildUrl(base: string, query: Record<string, QueryValue>) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, String(item));
      } else {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }

  private async authExistRequest<T>(
    method: 'GET' | 'POST',
    subPath: string,
    queryExtra: Record<string, QueryValue>,
    body: Record<string, unknown> | null = null,
  ) {
    if (!this.apiKey) throw new Error('GMGN_API_KEY is not configured');
    const { timestamp, client_id } = buildGmgnAuthQuery();
    const query = { ...queryExtra, timestamp, client_id };
    const url = this.buildUrl(`${this.host}${subPath}`, query);
    const headers: Record<string, string> = {
      'X-APIKEY': this.apiKey,
      'Content-Type': 'application/json',
      'User-Agent': 'sic-ai-api/1.0',
    };
    const bodyStr = body ? JSON.stringify(body) : null;
    const res = await fetch(url, {
      method,
      headers,
      body: bodyStr ?? undefined,
    });
    return this.parseResponse<T>(method, subPath, res);
  }

  private async authSignedRequest<T>(
    method: 'GET' | 'POST',
    subPath: string,
    queryExtra: Record<string, QueryValue>,
    body: Record<string, unknown> | null,
  ) {
    if (!this.apiKey || !this.privateKeyPem || !this.algorithm) {
      throw new Error('GMGN_API_KEY and GMGN_PRIVATE_KEY are required for signed trade routes');
    }
    const { timestamp, client_id } = buildGmgnAuthQuery();
    const query = { ...queryExtra, timestamp, client_id };
    const bodyStr = body !== null ? JSON.stringify(body) : '';
    const message = buildGmgnMessage(subPath, query, bodyStr, timestamp);
    const signature = signGmgnMessage(message, this.privateKeyPem, this.algorithm);
    const url = this.buildUrl(`${this.host}${subPath}`, query);
    const headers: Record<string, string> = {
      'X-APIKEY': this.apiKey,
      'X-Signature': signature,
      'Content-Type': 'application/json',
      'User-Agent': 'sic-ai-api/1.0',
    };
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? bodyStr : undefined,
    });
    return this.parseResponse<T>(method, subPath, res);
  }

  private async parseResponse<T>(method: string, path: string, res: Response) {
    const text = await res.text();
    let json: GmgnApiResponse<T>;
    try {
      json = JSON.parse(text) as GmgnApiResponse<T>;
    } catch {
      throw new GmgnOpenApiError(method, path, res.status, undefined, undefined, text.slice(0, 200));
    }
    if (json.code !== 0) {
      this.logger.warn(`${method} ${path} GMGN error code=${json.code} error=${json.error}`);
      throw new GmgnOpenApiError(
        method,
        path,
        res.status,
        json.code,
        json.error,
        json.message,
      );
    }
    return json.data;
  }
}
