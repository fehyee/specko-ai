import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  CopyTradeTaskStatus,
  ExecutionOrderKind,
  ExecutionOrderStatus,
  ExecutionProvider,
} from '@prisma/client';
import { parseUnits } from 'ethers';

import { PrismaService } from '../prisma/prisma.service';
import { emitExecutionFilled } from '../events/emit-execution-filled';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { HeliusService } from '../providers/helius/helius.service';
import { JUPITER_SOL_MINT } from './providers/jupiter/jupiter-openapi.client';
import { LIFI_NATIVE_TOKEN } from './providers/lifi/lifi-chains';
import { LifiTurnkeyExecutionProvider } from './providers/lifi-turnkey-execution.provider';
import {
  isRobinhoodCashToken,
} from './providers/robinhood/robinhood-tokens';
import { RobinhoodBlockscoutClient } from './providers/robinhood/blockscout.client';
import { buildSwapFillBreakdown } from './trade-fill-meta';
import { isTurnkeyLifiLane } from './trade-execution-provider';

const POLL_MS = 20_000;
const MAX_FAILURES = 5;

@Injectable()
export class CopyTradePollerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CopyTradePollerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly helius: HeliusService,
    private readonly lifiTurnkey: LifiTurnkeyExecutionProvider,
    private readonly dextools: DexToolsService,
    private readonly blockscout: RobinhoodBlockscoutClient,
  ) {}

  onModuleInit() {
    if (!isTurnkeyLifiLane()) {
      this.logger.log('Copy poller idle (not on Turnkey lane).');
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, POLL_MS);
    this.logger.log(`Copy trade poller every ${POLL_MS / 1000}s (sol + robinhood)`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const tasks = await this.prisma.copyTradeTask.findMany({
        where: {
          status: CopyTradeTaskStatus.ARMED,
          chain: { in: ['sol', 'robinhood'] },
        },
        take: 25,
        include: {
          tradingAccount: { include: { wallets: true } },
        },
      });
      for (const task of tasks) {
        try {
          if (task.chain === 'robinhood') {
            await this.processRobinhoodTask(task);
          } else {
            await this.processSolTask(task);
          }
        } catch (err) {
          this.logger.warn(
            `Copy task ${task.id.slice(0, 8)} failed: ${err instanceof Error ? err.message : String(err)}` +
              ` · chain=${task.chain} target=${task.targetWallet.slice(0, 6)}… failures=${task.failureCount + 1}`,
          );
          const failures = task.failureCount + 1;
          await this.prisma.copyTradeTask.update({
            where: { id: task.id },
            data: {
              failureCount: failures,
              status:
                failures >= MAX_FAILURES
                  ? CopyTradeTaskStatus.AUTO_PAUSED
                  : CopyTradeTaskStatus.ARMED,
            },
          });
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async processSolTask(task: {
    id: string;
    userId: string;
    tradingAccountId: string;
    targetWallet: string;
    rules: unknown;
    failureCount: number;
    lastMirroredAt: Date | null;
    createdAt: Date;
    tradingAccount: {
      turnkeySubOrgId: string | null;
      wallets: Array<{ chain: string; address: string }>;
    };
  }) {
    const userWallet = task.tradingAccount.wallets.find((w) => w.chain === 'sol');
    if (!userWallet) return;
    const orgId =
      task.tradingAccount.turnkeySubOrgId || process.env.TURNKEY_ORGANIZATION_ID || '';
    if (!orgId || !this.lifiTurnkey.canExecute()) return;

    const since = task.lastMirroredAt ?? task.createdAt;
    const sigs = await this.helius.getRecentSignatures(task.targetWallet, {
      limit: 15,
    });
    const fresh = sigs.filter((s) => {
      if (!s.blockTime) return false;
      return s.blockTime * 1000 > since.getTime();
    });
    if (fresh.length === 0) return;

    for (const sig of [...fresh].reverse()) {
      const parsed = await this.helius.getParsedSwapHint(sig.signature, task.targetWallet);
      if (!parsed || parsed.side !== 'buy' || !parsed.tokenMint) continue;

      const rules = (task.rules ?? {}) as { maxBuyNative?: string };
      const maxSol = Number(rules.maxBuyNative ?? '0.05');
      if (!Number.isFinite(maxSol) || maxSol <= 0) continue;
      const lamports = String(Math.round(maxSol * 1e9));

      const quote = await this.lifiTurnkey.quote({
        chain: 'sol',
        fromAddress: userWallet.address,
        inputToken: JUPITER_SOL_MINT,
        outputToken: parsed.tokenMint,
        inputAmount: lamports,
        slippageBps: 150,
      });

      const routeProvider =
        quote.routeProvider === 'jupiter' || quote.routeProvider === 'lifi'
          ? quote.routeProvider
          : 'jupiter';

      const exec = await this.lifiTurnkey.executeQuotedSwap({
        chain: 'sol',
        fromAddress: userWallet.address,
        organizationId: orgId,
        lifiQuote: {
          routeProvider,
          transaction: quote.transaction,
          requestId: quote.requestId,
          raw: quote.raw,
        },
      });

      const fillMeta = await buildSwapFillBreakdown({
        dextools: this.dextools,
        chain: 'sol',
        inputMint: JUPITER_SOL_MINT,
        outputMint: parsed.tokenMint,
        inputAmountRaw: lamports,
        outputAmountRaw: quote.estimatedOutput,
      });

      const filledOrder = await this.prisma.executionOrder.create({
        data: {
          userId: task.userId,
          tradingAccountId: task.tradingAccountId,
          provider: ExecutionProvider.SELF_CUSTODY,
          chain: 'sol',
          kind: ExecutionOrderKind.COPY_MIRROR,
          side: fillMeta.side,
          baseToken: JUPITER_SOL_MINT,
          quoteToken: parsed.tokenMint,
          amountIn: lamports,
          amountOut: quote.estimatedOutput,
          providerOrderId: exec.hash,
          status: ExecutionOrderStatus.FILLED,
          feeBreakdown: fillMeta as object,
          txHashes: [exec.hash],
          submittedAt: new Date(),
          filledAt: new Date(),
        },
      });
      emitExecutionFilled(filledOrder);

      await this.prisma.copyTradeTask.update({
        where: { id: task.id },
        data: {
          lastMirroredAt: new Date((sig.blockTime ?? Date.now() / 1000) * 1000),
          failureCount: 0,
          providerTaskRef: sig.signature,
        },
      });

      this.logger.log(
        `Mirrored buy ${parsed.tokenMint.slice(0, 6)}… for task ${task.id.slice(0, 8)} tx=${exec.hash}`,
      );
      return;
    }

    const newest = fresh[0];
    if (newest?.blockTime) {
      await this.prisma.copyTradeTask.update({
        where: { id: task.id },
        data: { lastMirroredAt: new Date(newest.blockTime * 1000) },
      });
    }
  }

  private async processRobinhoodTask(task: {
    id: string;
    userId: string;
    tradingAccountId: string;
    targetWallet: string;
    rules: unknown;
    failureCount: number;
    lastMirroredAt: Date | null;
    createdAt: Date;
    tradingAccount: {
      turnkeySubOrgId: string | null;
      wallets: Array<{ chain: string; address: string }>;
    };
  }) {
    const userWallet = task.tradingAccount.wallets.find((w) => w.chain === 'robinhood');
    if (!userWallet) return;
    const orgId =
      task.tradingAccount.turnkeySubOrgId || process.env.TURNKEY_ORGANIZATION_ID || '';
    if (!orgId || !this.lifiTurnkey.canExecute()) return;

    const since = task.lastMirroredAt ?? task.createdAt;
    const buys = await this.blockscout.detectBuysSince(
      task.targetWallet,
      since,
      isRobinhoodCashToken,
    );
    if (buys.length === 0) return;

    for (const buy of buys) {
      const rules = (task.rules ?? {}) as { maxBuyNative?: string };
      const maxEth = Number(rules.maxBuyNative ?? '0.01');
      if (!Number.isFinite(maxEth) || maxEth <= 0) continue;
      const wei = parseUnits(String(maxEth), 18).toString();

      const quote = await this.lifiTurnkey.quote({
        chain: 'robinhood',
        fromAddress: userWallet.address,
        inputToken: LIFI_NATIVE_TOKEN,
        outputToken: buy.tokenMint,
        inputAmount: wei,
        slippageBps: 150,
      });

      const exec = await this.lifiTurnkey.executeQuotedSwap({
        chain: 'robinhood',
        fromAddress: userWallet.address,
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
        chain: 'robinhood',
        inputMint: LIFI_NATIVE_TOKEN,
        outputMint: buy.tokenMint,
        inputAmountRaw: wei,
        outputAmountRaw: quote.estimatedOutput,
      });

      const filledOrder = await this.prisma.executionOrder.create({
        data: {
          userId: task.userId,
          tradingAccountId: task.tradingAccountId,
          provider: ExecutionProvider.SELF_CUSTODY,
          chain: 'robinhood',
          kind: ExecutionOrderKind.COPY_MIRROR,
          side: fillMeta.side,
          baseToken: LIFI_NATIVE_TOKEN,
          quoteToken: buy.tokenMint,
          amountIn: wei,
          amountOut: quote.estimatedOutput,
          providerOrderId: exec.hash,
          status: ExecutionOrderStatus.FILLED,
          feeBreakdown: {
            ...fillMeta,
            mirroredTx: buy.txHash,
          } as object,
          txHashes: [exec.hash],
          submittedAt: new Date(),
          filledAt: new Date(),
        },
      });
      emitExecutionFilled(filledOrder);

      await this.prisma.copyTradeTask.update({
        where: { id: task.id },
        data: {
          lastMirroredAt: buy.at,
          failureCount: 0,
          providerTaskRef: buy.txHash,
        },
      });

      this.logger.log(
        `Mirrored RH buy ${buy.tokenMint.slice(0, 8)}… for task ${task.id.slice(0, 8)} tx=${exec.hash}`,
      );
      return;
    }

    const newest = buys[buys.length - 1];
    if (newest) {
      await this.prisma.copyTradeTask.update({
        where: { id: task.id },
        data: { lastMirroredAt: newest.at },
      });
    }
  }
}
