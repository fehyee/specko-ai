import { Injectable, Logger } from '@nestjs/common';
import { publicIntelError } from '../../../common/provider-privacy';
import {
  NANSEN_BY_ID,
  type NansenCallContext,
  type NansenCapability,
} from './nansen.catalog';

export type NansenGatewayResult = {
  ok: boolean;
  status: number;
  capabilityId: string;
  path: string;
  data: unknown;
  error?: string;
  clipped?: boolean;
  /** Resolved date window sent to Nansen (when the capability uses one). */
  dateRange?: { from: string; to: string };
};

const MAX_JSON_CHARS = 28_000;

@Injectable()
export class NansenGatewayService {
  private readonly logger = new Logger(NansenGatewayService.name);
  private readonly baseUrl = (
    process.env.NANSEN_API_BASE_URL || 'https://api.nansen.ai'
  ).replace(/\/$/, '');

  isConfigured(): boolean {
    return Boolean(process.env.NANSEN_API_KEY?.trim());
  }

  getCapability(id: string): NansenCapability | undefined {
    return NANSEN_BY_ID[id];
  }

  /**
   * Call a catalog capability. Thin fetch — no analytics.
   * Pass `{ clip: false }` for full payloads (e.g. chart OHLCV).
   */
  async call(
    capabilityId: string,
    args: Record<string, unknown> = {},
    ctx: NansenCallContext = {},
    options: { clip?: boolean } = {},
  ): Promise<NansenGatewayResult> {
    const cap = NANSEN_BY_ID[capabilityId];
    if (!cap) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: '',
        data: null,
        error: `Unknown Nansen capability: ${capabilityId}`,
      };
    }

    const apiKey = process.env.NANSEN_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: 'NANSEN_API_KEY is not configured',
      };
    }

    const body = cap.buildBody(args, ctx);
    if (body === null) {
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error:
          'Missing required parameters (tokenAddress / walletAddress / chain / query). For 0x addresses pass chain explicitly (never invent ethereum) or resolve the target first.',
      };
    }

    if (cap.premiumLabels && body.premium_labels !== false) {
      body.premium_labels = true;
    }

    const dateRange = extractDateRange(body);

    const url = `${this.baseUrl}${cap.path}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
          'NANSEN-API-KEY': apiKey,
        },
        body: JSON.stringify(body),
      });

      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { raw: text.slice(0, 2000) };
      }

      if (!res.ok) {
        const errMsg = this.extractError(parsed, text, res.status);
        this.logger.warn(`Nansen ${capabilityId} ${res.status}: ${errMsg}`);
        return {
          ok: false,
          status: res.status,
          capabilityId,
          path: cap.path,
          data: parsed,
          error: errMsg,
          dateRange,
        };
      }

      const shouldClip = options.clip !== false;
      const { data, clipped } = shouldClip
        ? this.clipForModel(parsed)
        : { data: parsed, clipped: false };
      return {
        ok: true,
        status: res.status,
        capabilityId,
        path: cap.path,
        data,
        clipped,
        dateRange,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Nansen ${capabilityId} failed: ${msg}`);
      return {
        ok: false,
        status: 0,
        capabilityId,
        path: cap.path,
        data: null,
        error: msg,
        dateRange,
      };
    }
  }

  /**
   * Low-level POST for legacy wrappers (holders / smart money holdings).
   */
  async postRaw(path: string, body: Record<string, unknown>): Promise<{
    ok: boolean;
    status: number;
    data: unknown;
    error?: string;
  }> {
    const apiKey = process.env.NANSEN_API_KEY?.trim();
    if (!apiKey) {
      return { ok: false, status: 0, data: null, error: 'NANSEN_API_KEY is not configured' };
    }
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
          'NANSEN-API-KEY': apiKey,
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { raw: text.slice(0, 2000) };
      }
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          data: parsed,
          error: this.extractError(parsed, text, res.status),
        };
      }
      return { ok: true, status: res.status, data: parsed };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private extractError(parsed: unknown, text: string, status: number): string {
    if (parsed && typeof parsed === 'object') {
      const o = parsed as Record<string, unknown>;
      for (const key of ['detail', 'message', 'error', 'msg']) {
        const v = o[key];
        if (typeof v === 'string' && v.trim()) return publicIntelError(v.trim());
        if (Array.isArray(v) && v.length) {
          return publicIntelError(
            v
              .map((x) => (typeof x === 'object' && x && 'msg' in x ? String((x as any).msg) : String(x)))
              .join('; '),
          );
        }
      }
    }
    const snippet = text.replace(/\s+/g, ' ').slice(0, 400);
    if (status === 403) {
      return publicIntelError(snippet, 'Live intel access limited');
    }
    return publicIntelError(snippet, `Live intel unavailable (${status})`);
  }

  private clipForModel(data: unknown): { data: unknown; clipped: boolean } {
    const json = JSON.stringify(data);
    if (json.length <= MAX_JSON_CHARS) return { data, clipped: false };

    // Prefer clipping array fields common in Nansen responses
    if (data && typeof data === 'object') {
      const obj = { ...(data as Record<string, unknown>) };
      for (const key of ['data', 'items', 'results', 'holdings', 'holders']) {
        const arr = obj[key];
        if (Array.isArray(arr) && arr.length > 15) {
          obj[key] = arr.slice(0, 15);
          obj._clipped = true;
          obj._originalCount = arr.length;
          const again = JSON.stringify(obj);
          if (again.length <= MAX_JSON_CHARS) {
            return { data: obj, clipped: true };
          }
        }
      }
    }

    return {
      data: {
        _clipped: true,
        preview: json.slice(0, MAX_JSON_CHARS),
        note: 'Payload truncated for model context. Summarize from preview.',
      },
      clipped: true,
    };
  }
}

function extractDateRange(
  body: Record<string, unknown>,
): { from: string; to: string } | undefined {
  const date = body.date;
  if (!date || typeof date !== 'object' || Array.isArray(date)) return undefined;
  const o = date as Record<string, unknown>;
  const from = typeof o.from === 'string' ? o.from : '';
  const to = typeof o.to === 'string' ? o.to : '';
  if (!from || !to) return undefined;
  return { from, to };
}
