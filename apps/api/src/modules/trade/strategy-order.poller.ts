import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ExecutionOrderKind,
  ExecutionOrderStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { emitExecutionFilled } from '../events/emit-execution-filled';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { LIFI_NATIVE_TOKEN } from './providers/lifi/lifi-chains';
import { LifiTurnkeyExecutionProvider } from './providers/lifi-turnkey-execution.provider';
import { TRADE_LAUNCH_EVM_CHAINS, isTradeLaunchEvmChain } from './trade-chain-matrix';
import { buildSwapFillBreakdown } from './trade-fill-meta';
import { isTurnkeyLifiLane } from './trade-execution-provider';

const DEFAULT_POLL_MS = 20_000;

const LOCAL_STRATEGY_TYPES = ['local_oco', 'local_limit_buy', 'local_limit_sell'] as const;

type LocalStrategyParams = {
  chain?: string;
  walletAddress?: string;
  inputMint?: string;
  outputMint?: string;
  inputAmount?: string;
  triggerMint?: string;
  triggerPriceUsd?: number;
  tpPriceUsd?: number;
  slPriceUsd?: number;
  slippageBps?: number;
  organizationId?: string;
};

@Injectable()
export class StrategyOrderPollerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StrategyOrderPollerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly lifiTurnkey: LifiTurnkeyExecutionProvider,
    private readonly dextools: DexToolsService,
  ) {}

  onModuleInit() {
    if (!isTurnkeyLifiLane()) {
      this.logger.log('Strategy poller idle (not on Turnkey lane).');
      return;
    }
    if (process.env.STRATEGY_POLLER_ENABLED?.trim() === 'false') {
      this.logger.log('Strategy poller disabled via STRATEGY_POLLER_ENABLED=false.');
      return;
    }
    const ms = Number(process.env.STRATEGY_POLL_MS ?? DEFAULT_POLL_MS);
    const interval = Number.isFinite(ms) && ms >= 5_000 ? ms : DEFAULT_POLL_MS;
    this.timer = setInterval(() => {
      void this.tick();
    }, interval);
    this.logger.log(`Local strategy poller every ${interval / 1000}s`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const strategies = await this.prisma.executionStrategy.findMany({
        where: {
          status: 'open',
          subOrderType: { in: [...LOCAL_STRATEGY_TYPES] },
          executionOrder: {
            status: ExecutionOrderStatus.OPEN,
            chain: { in: [...TRADE_LAUNCH_EVM_CHAINS] },
            kind: ExecutionOrderKind.STRATEGY,
          },
        },
        take: 40,
        include: {
          executionOrder: {
            include: {
              tradingAccount: { include: { wallets: true } },
            },
          },
        },
      });

      for (const strategy of strategies) {
        try {
          await this.processStrategy(strategy);
        } catch (err) {
          this.logger.warn(
            `Strategy ${strategy.id.slice(0, 8)} failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async processStrategy(strategy: {
    id: string;
    subOrderType: string | null;
    params: unknown;
    executionOrder: {
      id: string;
      userId: string;
      tradingAccountId: string;
      chain: string;
      baseToken: string | null;
      quoteToken: string | null;
      amountIn: string | null;
      tradingAccount: {
        turnkeySubOrgId: string | null;
        wallets: Array<{ chain: string; address: string }>;
      };
    };
  }) {
    const kind = strategy.subOrderType ?? 'local_oco';
    const params = (strategy.params ?? {}) as LocalStrategyParams;
    const chain = String(params.chain || strategy.executionOrder.chain || '').toLowerCase();
    if (!isTradeLaunchEvmChain(chain)) return;

    const inputMint = String(params.inputMint ?? strategy.executionOrder.baseToken ?? '');
    const outputMint = String(
      params.outputMint ?? strategy.executionOrder.quoteToken ?? LIFI_NATIVE_TOKEN,
    );
    const inputAmount = String(params.inputAmount ?? strategy.executionOrder.amountIn ?? '');
    if (!inputMint || !inputAmount) return;

    const wallet =
      strategy.executionOrder.tradingAccount.wallets.find((w) => w.chain === chain) ??
      strategy.executionOrder.tradingAccount.wallets.find((w) =>
        isTradeLaunchEvmChain(w.chain),
      ) ??
      null;
    const walletAddress = params.walletAddress || wallet?.address;
    if (!walletAddress) return;

    const orgId =
      params.organizationId ||
      strategy.executionOrder.tradingAccount.turnkeySubOrgId ||
      process.env.TURNKEY_ORGANIZATION_ID ||
      '';
    if (!orgId || !this.lifiTurnkey.canExecute()) return;

    const triggerMint = String(params.triggerMint || inputMint);
    let spot: number | null = null;
    try {
      const snap = await this.dextools.getTokenSnapshot(chain, triggerMint);
      spot = snap.priceUsd ?? null;
    } catch {
      spot = null;
    }
    if (spot == null || !(spot > 0)) return;

    let fireLabel: string | null = null;
    if (kind === 'local_oco') {
      const tp = Number(params.tpPriceUsd);
      const sl = Number(params.slPriceUsd);
      if (!(tp > 0) || !(sl > 0)) return;
      if (spot >= tp) fireLabel = 'take_profit';
      else if (spot <= sl) fireLabel = 'stop_loss';
    } else if (kind === 'local_limit_buy') {
      const trigger = Number(params.triggerPriceUsd);
      if (!(trigger > 0)) return;
      if (spot <= trigger) fireLabel = 'limit_buy';
    } else if (kind === 'local_limit_sell') {
      const trigger = Number(params.triggerPriceUsd);
      if (!(trigger > 0)) return;
      if (spot >= trigger) fireLabel = 'limit_sell';
    }
    if (!fireLabel) return;

    const locked = await this.prisma.executionStrategy.updateMany({
      where: { id: strategy.id, status: 'open' },
      data: { status: 'triggering' },
    });
    if (locked.count === 0) return;

    try {
      const quote = await this.lifiTurnkey.quote({
        chain,
        fromAddress: walletAddress,
        inputToken: inputMint,
        outputToken: outputMint,
        inputAmount,
        slippageBps: Number(params.slippageBps ?? 150),
      });

      const exec = await this.lifiTurnkey.executeQuotedSwap({
        chain,
        fromAddress: walletAddress,
        organizationId: orgId,
        lifiQuote: {
          routeProvider: 'lifi',
          transactionRequest: quote.transactionRequest as never,
          transaction: quote.transaction,
          requestId: quote.requestId,
          raw: quote.raw,
        },
      });

      const fillMeta = await buildSwapFillBreakdown({
        dextools: this.dextools,
        chain,
        inputMint,
        outputMint,
        inputAmountRaw: inputAmount,
        outputAmountRaw: quote.estimatedOutput,
      });

      const filledOrder = await this.prisma.executionOrder.update({
        where: { id: strategy.executionOrder.id },
        data: {
          status: ExecutionOrderStatus.FILLED,
          amountOut: quote.estimatedOutput,
          providerOrderId: exec.hash,
          feeBreakdown: {
            ...fillMeta,
            triggerLeg: fireLabel,
            triggerSpotUsd: spot,
          } as object,
          txHashes: [exec.hash],
          filledAt: new Date(),
        },
      });
      emitExecutionFilled(filledOrder);
      await this.prisma.executionStrategy.update({
        where: { id: strategy.id },
        data: { status: 'filled' },
      });

      if (kind === 'local_oco') {
        await this.prisma.executionStrategy.updateMany({
          where: {
            status: { in: ['open', 'triggering'] },
            subOrderType: 'local_oco',
            id: { not: strategy.id },
            executionOrder: {
              tradingAccountId: strategy.executionOrder.tradingAccountId,
              chain,
              baseToken: inputMint,
              status: ExecutionOrderStatus.OPEN,
            },
          },
          data: { status: 'cancelled' },
        });
      }

      this.logger.log(
        `Local ${kind} ${fireLabel} on ${chain} for ${triggerMint.slice(0, 8)}… spot=$${spot} tx=${exec.hash}`,
      );
    } catch (err) {
      await this.prisma.executionStrategy.update({
        where: { id: strategy.id },
        data: { status: 'open' },
      });
      this.logger.warn(
        `Local ${kind} fire failed: ${err instanceof Error ? err.message : String(err)}` +
          ` · chain=${chain} strategy=${strategy.id.slice(0, 8)}…` +
          ` in=${inputMint.slice(0, 8)}… out=${outputMint.slice(0, 8)}… amt=${inputAmount}`,
      );
      throw err;
    }
  }
}
