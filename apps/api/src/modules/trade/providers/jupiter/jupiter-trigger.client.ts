import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { LifiTurnkeyExecutionProvider } from '../lifi-turnkey-execution.provider';

export const JUPITER_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const JUPITER_SOL_MINT = 'So11111111111111111111111111111111111111112';

type TriggerOrder = {
  id?: string;
  orderType?: string;
  orderState?: string;
  inputMint?: string;
  outputMint?: string;
  initialInputAmount?: string;
  remainingInputAmount?: string;
  triggerMint?: string;
  tpPriceUsd?: number;
  slPriceUsd?: number;
  triggerPriceUsd?: number;
  expiresAt?: number;
  createdAt?: number;
  [key: string]: unknown;
};

@Injectable()
export class JupiterTriggerClient {
  private readonly logger = new Logger(JupiterTriggerClient.name);
  /** walletPubkey → { jwt, expiresAtMs } */
  private readonly jwtCache = new Map<string, { token: string; expiresAt: number }>();

  constructor(private readonly turnkeyExec: LifiTurnkeyExecutionProvider) {}

  isConfigured(): boolean {
    return Boolean(process.env.JUPITER_API_KEY?.trim());
  }

  private baseUrl(): string {
    const root = (process.env.JUPITER_API_BASE_URL ?? 'https://api.jup.ag').replace(/\/$/, '');
    return `${root}/trigger/v2`;
  }

  private apiHeaders(jwt?: string, json = false): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (json) h['Content-Type'] = 'application/json';
    const key = process.env.JUPITER_API_KEY?.trim();
    if (key) h['x-api-key'] = key;
    if (jwt) h.Authorization = `Bearer ${jwt}`;
    return h;
  }

  async authenticate(input: {
    organizationId: string;
    walletPubkey: string;
  }): Promise<string> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('JUPITER_API_KEY is not configured.');
    }
    const cached = this.jwtCache.get(input.walletPubkey);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.token;
    }

    const challengeRes = await fetch(`${this.baseUrl()}/auth/challenge`, {
      method: 'POST',
      headers: this.apiHeaders(undefined, true),
      body: JSON.stringify({ walletPubkey: input.walletPubkey, type: 'message' }),
      signal: AbortSignal.timeout(15_000),
    });
    const challengeJson = (await challengeRes.json()) as { challenge?: string; error?: string };
    if (!challengeRes.ok || !challengeJson.challenge) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger auth challenge failed: ${challengeJson.error ?? challengeRes.status}`,
      );
    }

    const signature = await this.turnkeyExec.signSolanaMessage({
      organizationId: input.organizationId,
      fromAddress: input.walletPubkey,
      message: challengeJson.challenge,
    });

    const verifyRes = await fetch(`${this.baseUrl()}/auth/verify`, {
      method: 'POST',
      headers: this.apiHeaders(undefined, true),
      body: JSON.stringify({
        type: 'message',
        walletPubkey: input.walletPubkey,
        signature,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const verifyJson = (await verifyRes.json()) as { token?: string; error?: string };
    if (!verifyRes.ok || !verifyJson.token) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger auth verify failed: ${verifyJson.error ?? verifyRes.status}`,
      );
    }

    this.jwtCache.set(input.walletPubkey, {
      token: verifyJson.token,
      expiresAt: Date.now() + 23 * 60 * 60 * 1000,
    });
    return verifyJson.token;
  }

  private async ensureVault(jwt: string) {
    let vault = await fetch(`${this.baseUrl()}/vault`, {
      headers: this.apiHeaders(jwt),
      signal: AbortSignal.timeout(15_000),
    });
    if (!vault.ok) {
      vault = await fetch(`${this.baseUrl()}/vault/register`, {
        method: 'POST',
        headers: this.apiHeaders(jwt, true),
        body: '{}',
        signal: AbortSignal.timeout(15_000),
      });
    }
    if (!vault.ok) {
      const text = await vault.text().catch(() => '');
      this.logger.warn(`Vault ensure failed: ${vault.status} ${text.slice(0, 200)}`);
      throw new ServiceUnavailableException('Failed to resolve Jupiter Trigger vault.');
    }
  }

  async createSingleOrder(input: {
    organizationId: string;
    walletPubkey: string;
    inputMint: string;
    outputMint: string;
    inputAmount: string;
    triggerMint: string;
    triggerCondition: 'above' | 'below';
    triggerPriceUsd: number;
    slippageBps?: number;
    expiresAtMs?: number;
  }): Promise<{ id: string; txSignature?: string; raw: unknown }> {
    const jwt = await this.authenticate({
      organizationId: input.organizationId,
      walletPubkey: input.walletPubkey,
    });
    await this.ensureVault(jwt);

    if (!(input.triggerPriceUsd > 0)) {
      throw new ServiceUnavailableException('Trigger price must be greater than zero.');
    }
    if (input.inputMint === input.outputMint) {
      throw new ServiceUnavailableException('Input and output mints must differ.');
    }

    const craftRes = await fetch(`${this.baseUrl()}/deposit/craft`, {
      method: 'POST',
      headers: this.apiHeaders(jwt, true),
      body: JSON.stringify({
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        userAddress: input.walletPubkey,
        amount: input.inputAmount,
        orderType: 'price',
        orderSubType: 'single',
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const craft = (await craftRes.json()) as {
      requestId?: string;
      transaction?: string;
      error?: string;
    };
    if (!craftRes.ok || !craft.requestId || !craft.transaction) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger deposit craft failed: ${craft.error ?? JSON.stringify(craft).slice(0, 200)}`,
      );
    }

    const depositSignedTx = await this.turnkeyExec.signSolanaTransactionBase64(
      input.organizationId,
      input.walletPubkey,
      craft.transaction,
    );

    const expiresAt = input.expiresAtMs ?? Date.now() + 30 * 24 * 60 * 60 * 1000;
    const slip = input.slippageBps ?? 100;
    const orderRes = await fetch(`${this.baseUrl()}/orders/price`, {
      method: 'POST',
      headers: this.apiHeaders(jwt, true),
      body: JSON.stringify({
        orderType: 'single',
        depositRequestId: craft.requestId,
        depositSignedTx,
        userPubkey: input.walletPubkey,
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        inputAmount: input.inputAmount,
        triggerMint: input.triggerMint,
        triggerCondition: input.triggerCondition,
        triggerPriceUsd: input.triggerPriceUsd,
        slippageBps: slip,
        expiresAt,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const order = (await orderRes.json()) as {
      id?: string;
      txSignature?: string;
      error?: string;
    };
    if (!orderRes.ok || !order.id) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger limit create failed: ${order.error ?? JSON.stringify(order).slice(0, 240)}`,
      );
    }
    return { id: order.id, txSignature: order.txSignature, raw: order };
  }

  async createOcoOrder(input: {
    organizationId: string;
    walletPubkey: string;
    inputMint: string;
    outputMint: string;
    inputAmount: string;
    triggerMint: string;
    tpPriceUsd: number;
    slPriceUsd: number;
    slippageBps?: number;
    expiresAtMs?: number;
  }): Promise<{ id: string; txSignature?: string; raw: unknown }> {
    const jwt = await this.authenticate({
      organizationId: input.organizationId,
      walletPubkey: input.walletPubkey,
    });
    await this.ensureVault(jwt);

    if (!(input.tpPriceUsd > input.slPriceUsd)) {
      throw new ServiceUnavailableException('Take-profit price must be greater than stop-loss.');
    }

    const craftRes = await fetch(`${this.baseUrl()}/deposit/craft`, {
      method: 'POST',
      headers: this.apiHeaders(jwt, true),
      body: JSON.stringify({
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        userAddress: input.walletPubkey,
        amount: input.inputAmount,
        orderType: 'price',
        orderSubType: 'oco',
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const craft = (await craftRes.json()) as {
      requestId?: string;
      transaction?: string;
      error?: string;
    };
    if (!craftRes.ok || !craft.requestId || !craft.transaction) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger deposit craft failed: ${craft.error ?? JSON.stringify(craft).slice(0, 200)}`,
      );
    }

    const depositSignedTx = await this.turnkeyExec.signSolanaTransactionBase64(
      input.organizationId,
      input.walletPubkey,
      craft.transaction,
    );

    const expiresAt = input.expiresAtMs ?? Date.now() + 30 * 24 * 60 * 60 * 1000;
    const slip = input.slippageBps ?? 100;
    const orderRes = await fetch(`${this.baseUrl()}/orders/price`, {
      method: 'POST',
      headers: this.apiHeaders(jwt, true),
      body: JSON.stringify({
        orderType: 'oco',
        depositRequestId: craft.requestId,
        depositSignedTx,
        userPubkey: input.walletPubkey,
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        inputAmount: input.inputAmount,
        triggerMint: input.triggerMint,
        tpPriceUsd: input.tpPriceUsd,
        slPriceUsd: input.slPriceUsd,
        tpSlippageBps: slip,
        slSlippageBps: Math.max(slip, 2000),
        expiresAt,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const order = (await orderRes.json()) as {
      id?: string;
      txSignature?: string;
      error?: string;
    };
    if (!orderRes.ok || !order.id) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger OCO create failed: ${order.error ?? JSON.stringify(order).slice(0, 240)}`,
      );
    }
    return { id: order.id, txSignature: order.txSignature, raw: order };
  }

  async listActiveOrders(input: {
    organizationId: string;
    walletPubkey: string;
    limit?: number;
  }): Promise<TriggerOrder[]> {
    const jwt = await this.authenticate({
      organizationId: input.organizationId,
      walletPubkey: input.walletPubkey,
    });
    const qs = new URLSearchParams({
      state: 'active',
      limit: String(input.limit ?? 20),
      offset: '0',
    });
    const res = await fetch(`${this.baseUrl()}/orders/history?${qs}`, {
      headers: this.apiHeaders(jwt),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json()) as { orders?: TriggerOrder[]; error?: string };
    if (!res.ok) {
      this.logger.warn(`Trigger history failed: ${json.error ?? res.status}`);
      return [];
    }
    return json.orders ?? [];
  }

  async cancelOrder(input: {
    organizationId: string;
    walletPubkey: string;
    orderId: string;
  }): Promise<{ id: string; txSignature?: string; raw: unknown }> {
    const jwt = await this.authenticate({
      organizationId: input.organizationId,
      walletPubkey: input.walletPubkey,
    });
    const cancelRes = await fetch(
      `${this.baseUrl()}/orders/price/cancel/${encodeURIComponent(input.orderId)}`,
      {
        method: 'POST',
        headers: this.apiHeaders(jwt),
        signal: AbortSignal.timeout(20_000),
      },
    );
    const cancelData = (await cancelRes.json()) as {
      id?: string;
      transaction?: string;
      requestId?: string;
      error?: string;
    };
    if (!cancelRes.ok || !cancelData.transaction || !cancelData.requestId) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger cancel failed: ${cancelData.error ?? JSON.stringify(cancelData).slice(0, 200)}`,
      );
    }

    const signedTransaction = await this.turnkeyExec.signSolanaTransactionBase64(
      input.organizationId,
      input.walletPubkey,
      cancelData.transaction,
    );

    const confirmRes = await fetch(
      `${this.baseUrl()}/orders/price/confirm-cancel/${encodeURIComponent(input.orderId)}`,
      {
        method: 'POST',
        headers: this.apiHeaders(jwt, true),
        body: JSON.stringify({
          signedTransaction,
          cancelRequestId: cancelData.requestId,
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const confirm = (await confirmRes.json()) as {
      id?: string;
      txSignature?: string;
      error?: string;
    };
    if (!confirmRes.ok || !confirm.id) {
      throw new ServiceUnavailableException(
        `Jupiter Trigger confirm-cancel failed: ${confirm.error ?? JSON.stringify(confirm).slice(0, 200)}`,
      );
    }
    return { id: confirm.id, txSignature: confirm.txSignature, raw: confirm };
  }
}
