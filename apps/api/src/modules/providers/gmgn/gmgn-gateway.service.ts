import { Injectable, Logger } from '@nestjs/common';

import { publicIntelError } from '../../../common/provider-privacy';
import {
  buildGmgnAuthQuery,
  buildGmgnMessage,
  detectGmgnAlgorithm,
  normalizeGmgnPrivateKey,
  signGmgnMessage,
} from '../../trade/providers/gmgn/gmgn-signer';
import {
  GMGN_BY_ID,
  type GmgnCallContext,
  type GmgnCapability,
  type QueryValue,
} from './gmgn.catalog';

export type GmgnGatewayResult = {
  ok: boolean;
  status: number;
  capabilityId: string;
  path: string;
  data: unknown;
  error?: string;
  clipped?: boolean;
};

const MAX_JSON_CHARS = 28_000;

@Injectable()
export class GmgnGatewayService {
  private readonly logger = new Logger(GmgnGatewayService.name);
  private readonly host: string;
  private readonly apiKey?: string;
  private readonly privateKeyPem?: string;
  private readonly algorithm?: ReturnType<typeof detectGmgnAlgorithm>;

  constructor() {
    this.host = (process.env.GMGN_API_HOST || 'https://openapi.gmgn.ai').replace(/\/$/, '');
    const apiKey = process.env.GMGN_API_KEY?.trim();
    if (apiKey) this.apiKey = apiKey;
    const privateKeyRaw = process.env.GMGN_PRIVATE_KEY?.trim();
    if (privateKeyRaw) {
      try {
        this.privateKeyPem = normalizeGmgnPrivateKey(privateKeyRaw);
        this.algorithm = detectGmgnAlgorithm(this.privateKeyPem);
      } catch (error) {
        this.logger.warn(
          `GMGN_PRIVATE_KEY invalid — signed market routes disabled: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  canSign(): boolean {
    return Boolean(this.apiKey && this.privateKeyPem && this.algorithm);
  }

  getCapability(id: string): GmgnCapability | undefined {
    return GMGN_BY_ID[id];
  }

  async call(
    capabilityId: string,
    args: Record<string, unknown> = {},
    ctx: GmgnCallContext = {},
    options: { clip?: boolean } = {},
  ): Promise<GmgnGatewayResult> {
    const cap = GMGN_BY_ID[capabilityId];
    if (!cap) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: '',
        data: null,
        error: `Unknown market capability: ${capabilityId}`,
      };
    }

    if (!this.apiKey) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: 'GMGN_API_KEY is not configured',
      };
    }

    if (cap.auth === 'signed' && !this.canSign()) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: 'GMGN_PRIVATE_KEY required for this route',
      };
    }

    const built = cap.buildRequest(args, ctx);
    if (built === null) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: 'Missing required fields (chain / address / query)',
      };
    }

    try {
      const data = await this.request(
        cap.method,
        cap.path,
        built.query ?? {},
        built.body ?? null,
        cap.auth === 'signed',
      );
      const serialized = JSON.stringify(data ?? null);
      const clip = options.clip !== false && serialized.length > MAX_JSON_CHARS;
      return {
        ok: true,
        status: 200,
        capabilityId,
        path: cap.path,
        data: clip
          ? { clipped: true, preview: serialized.slice(0, MAX_JSON_CHARS) }
          : data,
        clipped: clip || undefined,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'request failed';
      this.logger.warn(`${cap.method} ${cap.path} failed: ${message}`);
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: publicIntelError(message),
      };
    }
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

  private async request(
    method: 'GET' | 'POST',
    subPath: string,
    queryExtra: Record<string, QueryValue>,
    body: Record<string, unknown> | null,
    signed: boolean,
  ) {
    const { timestamp, client_id } = buildGmgnAuthQuery();
    const query = { ...queryExtra, timestamp, client_id };
    const bodyStr = body !== null ? JSON.stringify(body) : method === 'POST' ? '{}' : '';
    const headers: Record<string, string> = {
      'X-APIKEY': this.apiKey!,
      'Content-Type': 'application/json',
      'User-Agent': 'sic-ai-api/1.0',
    };

    if (signed) {
      const message = buildGmgnMessage(subPath, query, bodyStr, timestamp);
      headers['X-Signature'] = signGmgnMessage(message, this.privateKeyPem!, this.algorithm!);
    }

    const url = this.buildUrl(`${this.host}${subPath}`, query);
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? bodyStr : undefined,
    });
    const text = await res.text();
    let json: { code?: number; error?: string; message?: string; data?: unknown };
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    if (json.code !== 0) {
      throw new Error(
        [
          `HTTP ${res.status}`,
          json.code != null ? `code=${json.code}` : null,
          json.error ? `error=${json.error}` : null,
          json.message ? `message=${json.message}` : null,
        ]
          .filter(Boolean)
          .join(' '),
      );
    }
    return json.data;
  }
}
