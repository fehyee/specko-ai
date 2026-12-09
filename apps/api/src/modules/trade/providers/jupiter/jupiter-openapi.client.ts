import { Injectable, Logger } from '@nestjs/common';

/** Jupiter wrapped SOL mint. */
export const JUPITER_SOL_MINT = 'So11111111111111111111111111111111111111112';

export type JupiterOrderParams = {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker: string;
  slippageBps?: number;
};

export type JupiterOrderResult = {
  transaction: string;
  requestId: string;
  outAmount: string;
  router?: string;
  mode?: string;
  raw: unknown;
};

function shortAddr(value: string, head = 6, tail = 4): string {
  const v = value.trim();
  if (v.length <= head + tail + 1) return v || '—';
  return `${v.slice(0, head)}…${v.slice(-tail)}`;
}

function jupiterErrorText(body: Record<string, unknown>, fallback: string): string {
  if (typeof body.error === 'string' && body.error.trim()) return body.error.trim();
  if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
  if (typeof body.errorMessage === 'string' && body.errorMessage.trim()) {
    return body.errorMessage.trim();
  }
  return fallback;
}

@Injectable()
export class JupiterOpenApiClient {
  private readonly logger = new Logger(JupiterOpenApiClient.name);

  isConfigured(): boolean {
    return Boolean(process.env.JUPITER_API_KEY?.trim());
  }

  private baseUrl(): string {
    return (process.env.JUPITER_API_BASE_URL ?? 'https://api.jup.ag').replace(/\/$/, '');
  }

  private headers(json = false): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (json) h['Content-Type'] = 'application/json';
    const key = process.env.JUPITER_API_KEY?.trim();
    if (key) h['x-api-key'] = key;
    return h;
  }

  normalizeMint(token: string): string {
    const t = token.trim();
    if (!t || t === 'native' || t === '11111111111111111111111111111111') {
      return JUPITER_SOL_MINT;
    }
    return t;
  }

  /**
   * Meta-aggregator order: quote + assembled tx.
   * @see https://developers.jup.ag/docs/swap/order-and-execute
   */
  async getOrder(params: JupiterOrderParams): Promise<JupiterOrderResult> {
    const inputMint = this.normalizeMint(params.inputMint);
    const outputMint = this.normalizeMint(params.outputMint);
    const amount = String(params.amount ?? '').trim();
    const taker = params.taker.trim();
    const ctx = {
      inputMint: shortAddr(inputMint, 8, 6),
      outputMint: shortAddr(outputMint, 8, 6),
      amount,
      taker: shortAddr(taker),
      slippageBps: params.slippageBps ?? null,
      apiKey: this.isConfigured(),
    };

    if (!amount || !/^\d+$/.test(amount)) {
      const msg = `Jupiter order rejected: invalid amount (${amount || 'empty'})`;
      this.logger.warn(`${msg} · ${JSON.stringify(ctx)}`);
      throw new Error(msg);
    }
    if (inputMint === outputMint) {
      const msg = 'Jupiter order rejected: inputMint === outputMint';
      this.logger.warn(`${msg} · ${JSON.stringify(ctx)}`);
      throw new Error(msg);
    }

    const qs = new URLSearchParams({
      inputMint,
      outputMint,
      amount,
      taker,
    });
    if (params.slippageBps != null) {
      qs.set('slippageBps', String(params.slippageBps));
    }

    const url = `${this.baseUrl()}/swap/v2/order?${qs.toString()}`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: this.headers(),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Jupiter order network error: ${reason} · ${JSON.stringify(ctx)}`);
      throw new Error(`Jupiter order network error: ${reason}`);
    }

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const jupMsg = jupiterErrorText(body, `Jupiter order failed (${res.status})`);
      const errorCode = body.errorCode ?? body.code ?? null;
      this.logger.warn(
        `Jupiter order failed: ${jupMsg} · status=${res.status}` +
          (errorCode != null ? ` code=${errorCode}` : '') +
          ` · ${JSON.stringify(ctx)}`,
      );
      throw new Error(jupMsg);
    }

    const transaction = typeof body.transaction === 'string' ? body.transaction : '';
    const requestId = typeof body.requestId === 'string' ? body.requestId : '';
    if (!transaction || !requestId) {
      const errMsg = jupiterErrorText(
        body,
        'Jupiter returned no transaction (is taker set? check API key)',
      );
      const errorCode = body.errorCode ?? body.code ?? null;
      this.logger.warn(
        `Jupiter order empty tx: ${errMsg}` +
          (errorCode != null ? ` · code=${errorCode}` : '') +
          ` · hasTx=${Boolean(transaction)} hasRequestId=${Boolean(requestId)}` +
          ` · ${JSON.stringify(ctx)}`,
      );
      throw new Error(errMsg);
    }

    return {
      transaction,
      requestId,
      outAmount: String(body.outAmount ?? body.otherAmountThreshold ?? '0'),
      router: typeof body.router === 'string' ? body.router : undefined,
      mode: typeof body.mode === 'string' ? body.mode : undefined,
      raw: body,
    };
  }

  /** Sign with Turnkey first, then land via Jupiter `/execute`. */
  async execute(params: {
    signedTransaction: string;
    requestId: string;
  }): Promise<{ signature: string; status: string; raw: unknown }> {
    const ctx = {
      requestId: shortAddr(params.requestId, 8, 6),
      signedTxBytes: params.signedTransaction?.length ?? 0,
      apiKey: this.isConfigured(),
    };

    const url = `${this.baseUrl()}/swap/v2/execute`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: this.headers(true),
        body: JSON.stringify({
          signedTransaction: params.signedTransaction,
          requestId: params.requestId,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Jupiter execute network error: ${reason} · ${JSON.stringify(ctx)}`);
      throw new Error(`Jupiter execute network error: ${reason}`);
    }

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg = jupiterErrorText(body, `Jupiter execute failed (${res.status})`);
      this.logger.warn(`Jupiter execute failed: ${msg} · status=${res.status} · ${JSON.stringify(ctx)}`);
      throw new Error(msg);
    }

    const status = String(body.status ?? '');
    const signature = String(body.signature ?? '');
    if (status && status.toLowerCase() !== 'success' && !signature) {
      const msg =
        typeof body.error === 'string' ? body.error : `Jupiter execute status: ${status}`;
      this.logger.warn(
        `Jupiter execute non-success: ${msg} · jupStatus=${status} · ${JSON.stringify(ctx)}`,
      );
      throw new Error(msg);
    }
    if (!signature) {
      this.logger.warn(`Jupiter execute returned no signature · jupStatus=${status} · ${JSON.stringify(ctx)}`);
      throw new Error('Jupiter execute returned no signature');
    }
    return { signature, status: status || 'Success', raw: body };
  }
}
