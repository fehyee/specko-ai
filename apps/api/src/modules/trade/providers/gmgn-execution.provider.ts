import { Injectable } from '@nestjs/common';

import type { ExecutionProvider, TradeQuoteRequest, TradeQuoteResult } from './execution-provider.interface';
import { GmgnOpenApiClient } from './gmgn/gmgn-openapi.client';
import type { GmgnUserInfoData } from './gmgn/gmgn-openapi.types';

/** Native / quote token addresses per chain (GMGN conventions). */
export const GMGN_CHAIN_CURRENCIES: Record<string, { native: string; usdc?: string }> = {
  sol: {
    native: 'So11111111111111111111111111111111111111112',
    usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  },
  bsc: {
    native: '0x0000000000000000000000000000000000000000',
    usdc: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  },
  base: {
    native: '0x0000000000000000000000000000000000000000',
    usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  },
  eth: {
    native: '0x0000000000000000000000000000000000000000',
    usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  },
  robinhood: {
    native: '0x0000000000000000000000000000000000000000',
  },
  arc: {
    native: '0x0000000000000000000000000000000000000000',
  },
  stable: {
    native: '0x0000000000000000000000000000000000000000',
  },
};

export const GMGN_WITHDRAW_HANDOFF_URL = 'https://gmgn.ai';

@Injectable()
export class GmgnExecutionProvider implements ExecutionProvider {
  readonly name = 'gmgn';

  constructor(private readonly client: GmgnOpenApiClient) {}

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  canExecute(): boolean {
    return this.client.canSign();
  }

  async quote(req: TradeQuoteRequest): Promise<TradeQuoteResult> {
    const data = await this.client.quoteOrder({
      chain: req.chain,
      from_address: req.fromAddress,
      input_token: req.inputToken,
      output_token: req.outputToken,
      input_amount: req.inputAmount,
      slippage: req.slippageBps ?? 100,
    });

    return {
      chain: req.chain,
      inputToken: data.input_token,
      outputToken: data.output_token,
      inputAmount: data.input_amount,
      estimatedOutput: data.output_amount,
      minOutput: data.min_output_amount,
      slippage: data.slippage,
      raw: data,
    };
  }

  async fetchUserInfo() {
    if (!this.isConfigured()) return null;
    return this.client.getUserInfo();
  }

  async fetchWalletHoldings(chain: string, walletAddress: string) {
    if (!this.canExecute()) return null;
    return this.client.getWalletHoldings(chain, walletAddress);
  }

  /** Normalize GMGN holdings payloads (`holdings` or `list`) into a display-friendly array. */
  normalizeHoldings(raw: unknown): Array<{
    symbol?: string;
    name?: string;
    address?: string;
    balance?: string | number;
    usdValue?: string | number;
  }> {
    if (!raw || typeof raw !== 'object') return [];
    const obj = raw as Record<string, unknown>;
    const list = Array.isArray(obj.holdings)
      ? obj.holdings
      : Array.isArray(obj.list)
        ? obj.list
        : Array.isArray(raw)
          ? raw
          : [];

    return list
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => {
        const token =
          item.token && typeof item.token === 'object'
            ? (item.token as Record<string, unknown>)
            : {};
        return {
          symbol: (token.symbol ?? item.symbol) as string | undefined,
          name: (token.name ?? item.name) as string | undefined,
          address: (token.address ?? item.address ?? item.token_address) as string | undefined,
          balance: (item.balance ?? item.amount ?? item.ui_amount) as string | number | undefined,
          usdValue: (item.usd_value ?? item.usdValue ?? item.value_usd) as string | number | undefined,
        };
      });
  }

  async fetchStrategyOrders(chain: string, groupTag?: string) {
    if (!this.canExecute()) return null;
    const extra = groupTag ? { group_tag: groupTag } : {};
    return this.client.getStrategyOrders(chain, extra);
  }

  async executeSwap(body: Record<string, unknown>) {
    return this.client.swap(body);
  }

  async createStrategy(body: Record<string, unknown>) {
    return this.client.createStrategyOrder(body);
  }

  async cancelStrategy(body: Record<string, unknown>) {
    return this.client.cancelStrategyOrder(body);
  }

  extractStrategyOrders(data: Record<string, unknown> | null | undefined): unknown[] {
    if (!data) return [];
    const list = data.list ?? data.orders;
    return Array.isArray(list) ? list : [];
  }

  extractWalletAddresses(info: GmgnUserInfoData | null): Array<{ chain: string; address: string }> {
    if (!info) return [];
    const rows: Array<{ chain: string; address: string }> = [];
    if (Array.isArray(info.wallets)) {
      for (const row of info.wallets) {
        if (row?.chain && row?.address) {
          rows.push({ chain: String(row.chain), address: String(row.address) });
        }
      }
    }
    if (info.wallet_address && typeof info.wallet_address === 'string') {
      rows.push({ chain: 'sol', address: info.wallet_address });
    }
    return rows;
  }
}
