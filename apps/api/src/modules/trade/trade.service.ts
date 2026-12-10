import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CopyTradeTaskStatus,
  ExecutionOrderKind,
  ExecutionOrderStatus,
  ExecutionProvider as ExecutionProviderEnum,
  MessageRole,
  Prisma,
  TradingAccountStatus,
  WithdrawWhitelistStatus,
  WithdrawalRequestStatus,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { FeatureFlagsService } from '../platform/feature-flags.service';
import { PrismaService } from '../prisma/prisma.service';
import { emitExecutionFilled } from '../events/emit-execution-filled';
import { DexToolsService } from '../providers/dextools/dextools.service';
import { HeliusService } from '../providers/helius/helius.service';
import {
  AddWithdrawWhitelistDto,
  CancelStrategyOrderDto,
  ConfirmTradeActionDto,
  SendTradeMessageDto,
  SwapExecuteDto,
  SwapQuoteDto,
} from './dto/trade.dto';
import {
  GMGN_WITHDRAW_HANDOFF_URL,
  GmgnExecutionProvider,
} from './providers/gmgn-execution.provider';
import { LifiTurnkeyExecutionProvider } from './providers/lifi-turnkey-execution.provider';
import { TurnkeyWalletService } from './providers/turnkey/turnkey-wallet.service';
import {
  JupiterTriggerClient,
  JUPITER_SOL_MINT,
  JUPITER_USDC_MINT,
} from './providers/jupiter/jupiter-trigger.client';
import { TradeAgentService, guideUnsupportedTradeCommand } from './trade-agent.service';
import { assertWithdrawTotp } from '../auth/totp';
import { TRADE_CHAIN_MATRIX, TRADE_LAUNCH_EVM_CHAINS, getChainCapability, isChainEnabled, isTradeLaunchChain, isTradeLaunchEvmChain } from './trade-chain-matrix';
import { isTurnkeyLifiLane } from './trade-execution-provider';
import {
  buildStrategyBody,
  buildSwapPair,
  parseCopyIntent,
  parseStrategyIntent,
  parseSwapIntent,
  parseWithdrawIntent,
} from './trade-intent.parser';
import { formatRawTokenAmount, resolveTokenMeta } from './token-amount';
import {
  buildSwapFillBreakdown,
  isCashMint,
  isEvmNative,
  isSolMint,
  isStableMint,
  PNL_EVM_NATIVE,
  PNL_SOL_MINT,
  rawAmountToUi,
} from './trade-fill-meta';
import { LIFI_NATIVE_TOKEN, LIFI_SOL_NATIVE } from './providers/lifi/lifi-chains';
import {
  knownErc20ForChain,
  nativeSymbolForEvmChain,
  resolveEvmWithdrawToken,
  ROBINHOOD_USDG,
} from './providers/evm-known-tokens';
import { discoverErc20Balances, fetchErc20TokenMeta } from './providers/evm-token-discovery';

const TRADE_FLAG = 'trade_execution';
/** Wrapped SOL — used for pricing / icons of native SOL balances. */
const SOL_MINT = JUPITER_SOL_MINT;
const EVM_NATIVE = PNL_EVM_NATIVE;

type TradeHolding = {
  symbol?: string;
  name?: string;
  address?: string;
  balance?: string | number;
  usdValue?: string | number;
  priceUsd?: number;
  logo?: string;
  decimals?: number;
};

type ConfirmPayload = {
  kind?: string;
  swap?: Record<string, unknown>;
  strategy?: Record<string, unknown>;
  triggerOco?: {
    walletPubkey: string;
    inputMint: string;
    outputMint?: string;
    inputAmount: string;
    triggerMint: string;
    tpPriceUsd: number;
    slPriceUsd: number;
    slippageBps?: number;
  };
  triggerSingle?: {
    walletPubkey: string;
    inputMint: string;
    outputMint: string;
    inputAmount: string;
    triggerMint: string;
    triggerCondition: 'above' | 'below';
    triggerPriceUsd: number;
    slippageBps?: number;
    subOrderType?: string;
  };
  localOco?: {
    chain: string;
    walletAddress: string;
    inputMint: string;
    outputMint: string;
    inputAmount: string;
    tpPriceUsd: number;
    slPriceUsd: number;
    slippageBps?: number;
  };
  localLimit?: {
    chain: string;
    walletAddress: string;
    inputMint: string;
    outputMint: string;
    inputAmount: string;
    triggerMint: string;
    triggerPriceUsd: number;
    subOrderType: 'local_limit_buy' | 'local_limit_sell';
    slippageBps?: number;
  };
  cancel?: { chain: string; orderId: string; from: string };
  copy?: { chain: string; targetWallet: string; rules: Record<string, unknown> };
  withdraw?: {
    chain: string;
    token: string;
    amount: string;
    destination: string;
    handoff?: boolean;
    /** When true, confirm adds the destination to the allowlist first. */
    ensureAllowlisted?: boolean;
  };
  lifiQuote?: Record<string, unknown>;
  quote?: Record<string, unknown>;
  organizationId?: string;
};
@Injectable()
export class TradeService {
  private readonly logger = new Logger(TradeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagsService,
    private readonly agent: TradeAgentService,
    private readonly gmgn: GmgnExecutionProvider,
    private readonly lifiTurnkey: LifiTurnkeyExecutionProvider,
    private readonly turnkeyWallets: TurnkeyWalletService,
    private readonly dextools: DexToolsService,
    private readonly helius: HeliusService,
    private readonly jupiterTrigger: JupiterTriggerClient,
  ) {}

  private dextoolsChain(chain: string): string {
    const c = chain.toLowerCase();
    if (c === 'sol' || c === 'solana') return 'solana';
    if (c === 'eth' || c === 'ethereum') return 'ethereum';
    if (c === 'bnb') return 'bsc';
    return c;
  }

  private formatUsd(value: number | undefined | null): string | null {
    if (value == null || !Number.isFinite(value)) return null;
    return value.toLocaleString(undefined, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: value >= 100 ? 2 : 4,
    });
  }

  private holdingUsd(h: TradeHolding): number | null {
    if (h.usdValue != null && h.usdValue !== '') {
      const n = Number(h.usdValue);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  private async enrichHoldings(chain: string, holdings: TradeHolding[]): Promise<TradeHolding[]> {
    if (!holdings.length || !this.dextools.isConfigured()) return holdings;

    const dexChain = this.dextoolsChain(chain);
    const needPrice = holdings
      .map((h, index) => ({ h, index }))
      .filter(({ h }) => h.usdValue == null && (h.address || h.symbol))
      .slice(0, 8);
    if (!needPrice.length) return holdings;

    const next = holdings.slice();
    for (const { h, index } of needPrice) {
      const mint =
        h.address ||
        ((h.symbol || '').toUpperCase() === 'SOL'
          ? SOL_MINT
          : (h.symbol || '').toUpperCase() === 'ETH'
            ? EVM_NATIVE
            : undefined);
      if (!mint) continue;
      try {
        let snap = await this.dextools.getTokenSnapshot(dexChain, mint).catch(() => null);
        if ((!snap || snap.priceUsd == null) && isEvmNative(mint)) {
          snap = await this.dextools
            .getTokenSnapshot('ethereum', '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')
            .catch(() => null);
        }
        if (!snap) {
          next[index] = { ...h, address: h.address || mint };
          continue;
        }
        const bal = Number(h.balance);
        const price = snap.priceUsd;
        let usdValue = this.holdingUsd(h) ?? undefined;
        if (
          usdValue == null &&
          price != null &&
          Number.isFinite(bal) &&
          Number.isFinite(price)
        ) {
          usdValue = Number((price * bal).toFixed(6));
        }
        next[index] = {
          ...h,
          address: h.address || mint,
          symbol: h.symbol || snap.symbol,
          name: h.name || snap.name,
          logo: snap.logo || h.logo,
          priceUsd: price ?? h.priceUsd,
          usdValue: usdValue ?? h.usdValue,
          decimals: snap.decimals ?? h.decimals,
        };
      } catch {
        next[index] = { ...h, address: h.address || mint };
      }
    }

    return next;
  }

  private mergeHoldings(base: TradeHolding[], onchain: TradeHolding[]): TradeHolding[] {
    const map = new Map<string, TradeHolding>();
    const keyOf = (h: TradeHolding) => {
      const a = (h.address || '').trim();
      if (a) return a.toLowerCase();
      return (h.symbol || '').trim().toLowerCase();
    };
    for (const h of base) {
      const k = keyOf(h);
      if (k) map.set(k, h);
    }
    for (const h of onchain) {
      const k = keyOf(h);
      if (!k) continue;
      const prev = map.get(k);
      if (!prev) {
        map.set(k, h);
        continue;
      }
      map.set(k, {
        ...prev,
        ...h,
        symbol: h.symbol || prev.symbol,
        name: h.name || prev.name,
        logo: h.logo || prev.logo,
        usdValue: h.usdValue ?? prev.usdValue,
        priceUsd: h.priceUsd ?? prev.priceUsd,
        balance: h.balance ?? prev.balance,
        decimals: h.decimals ?? prev.decimals,
        address: h.address || prev.address,
      });
    }
    return [...map.values()];
  }

  private async fetchSolPortfolio(address: string): Promise<TradeHolding[]> {
    const holdings: TradeHolding[] = [];

    try {
      const bal = await this.helius.getWalletBalances(address);
      const sol = bal.normalized.nativeBalance;
      if (sol > 0) {
        holdings.push({
          symbol: 'SOL',
          name: 'Solana',
          address: SOL_MINT,
          balance: Number(sol.toFixed(9)).toString().replace(/\.?0+$/, '') || '0',
          decimals: 9,
        });
      }
    } catch {
      const solBal = await this.fetchSolNativeBalance(address);
      if (solBal != null && Number(solBal) > 0) {
        holdings.push({
          symbol: 'SOL',
          name: 'Solana',
          address: SOL_MINT,
          balance: solBal,
          decimals: 9,
        });
      }
    }

    try {
      const spl = await this.helius.getParsedSplBalances(address);
      const metaByMint = new Map<
        string,
        {
          symbol?: string;
          name?: string;
          logo?: string;
          priceUsd?: number;
        }
      >();
      try {
        const das = await this.helius.getFungibleAssetMeta(address);
        for (const row of das) {
          metaByMint.set(row.mint, {
            symbol: row.symbol,
            name: row.name,
            logo: row.logo,
            priceUsd: row.priceUsd,
          });
          if (row.mint === SOL_MINT) continue;
          if (!spl.some((s) => s.mint === row.mint) && row.uiAmount && row.uiAmount > 0) {
            spl.push({
              mint: row.mint,
              uiAmount: row.uiAmount,
              amount: String(row.uiAmount),
              decimals: row.decimals ?? 0,
            });
          }
        }
      } catch {
        // DAS metadata is optional
      }
      for (const row of spl) {
        if (row.mint === SOL_MINT) continue;
        const meta = metaByMint.get(row.mint);
        const price = meta?.priceUsd;
        const usdValue =
          price != null && Number.isFinite(price)
            ? Number((price * row.uiAmount).toFixed(6))
            : undefined;
        holdings.push({
          address: row.mint,
          symbol: meta?.symbol,
          name: meta?.name,
          logo: meta?.logo,
          balance: Number(row.uiAmount.toFixed(8)).toString().replace(/\.?0+$/, '') || '0',
          decimals: row.decimals,
          priceUsd: price,
          usdValue,
        });
      }
    } catch {
      // SPL read is best-effort; native still shown
    }

    return holdings;
  }

  private async fetchEvmPortfolio(
    chain: string,
    address: string,
    extraMints: string[] = [],
  ): Promise<TradeHolding[]> {
    const holdings: TradeHolding[] = [];
    const c = chain.toLowerCase();
    const seen = new Set<string>();

    try {
      const native = await this.lifiTurnkey.getEvmNativeBalance(c, address);
      if (native.eth > 0) {
        const nativeMeta = nativeSymbolForEvmChain(c);
        seen.add(EVM_NATIVE.toLowerCase());
        holdings.push({
          symbol: nativeMeta.symbol,
          name: nativeMeta.name,
          address: EVM_NATIVE,
          balance: Number(native.eth.toFixed(8)).toString().replace(/\.?0+$/, '') || '0',
          decimals: 18,
        });
      }
    } catch {
      // native read best-effort
    }

    const known = knownErc20ForChain(c);
    const probe = new Map<string, { symbol?: string; decimals?: number; name?: string; logo?: string }>();
    const discovered = await discoverErc20Balances(c, address).catch(() => ({
      tokens: [] as Awaited<ReturnType<typeof discoverErc20Balances>>['tokens'],
      complete: false,
    }));
    for (const token of discovered.tokens) {
      if (seen.has(token.address)) continue;
      if (!(token.uiAmount > 0)) continue;
      seen.add(token.address);
      holdings.push({
        symbol: token.symbol,
        name: token.name,
        address: token.address,
        logo: token.logo,
        balance: Number(token.uiAmount.toFixed(8)).toString().replace(/\.?0+$/, '') || '0',
        decimals: token.decimals,
      });
    }

    if (!discovered.complete) {
      for (const token of known) {
        probe.set(token.address.toLowerCase(), {
          symbol: token.symbol,
          decimals: token.decimals,
        });
      }
    }
    for (const mint of extraMints) {
      const key = mint.trim().toLowerCase();
      if (!key.startsWith('0x') || isEvmNative(key)) continue;
      if (seen.has(key)) continue;
      if (!probe.has(key)) probe.set(key, {});
    }

    for (const [mint, meta] of probe) {
      if (seen.has(mint)) continue;
      try {
        const bal = await this.lifiTurnkey.getErc20Balance(c, address, mint);
        if (!bal || !(bal.ui > 0)) continue;
        seen.add(mint);
        holdings.push({
          symbol: meta.symbol,
          address: mint,
          balance: Number(bal.ui.toFixed(8)).toString().replace(/\.?0+$/, '') || '0',
          decimals: bal.decimals ?? meta.decimals,
        });
      } catch {
        // skip token
      }
    }

    return holdings;
  }

  private async assertTradeEnabled(userId: string, role: string) {
    const enabled = await this.featureFlags.isEnabled(userId, role, TRADE_FLAG);
    if (!enabled) {
      throw new ForbiddenException('Specko Trade is not enabled for your account.');
    }
  }
  private async ensureSession(userId: string) {
    return this.prisma.tradeSession.upsert({
      where: { userId },
      create: { userId },
      update: {},
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
  }
  private async ensureTradingAccount(userId: string) {
    const provider = isTurnkeyLifiLane()
      ? ExecutionProviderEnum.SELF_CUSTODY
      : ExecutionProviderEnum.GMGN;
    return this.prisma.tradingAccount.upsert({
      where: { userId },
      create: {
        userId,
        provider,
        status: TradingAccountStatus.PENDING_SETUP,
      },
      update: {},
      include: { wallets: true, withdrawWhitelist: true },
    });
  }

  private async syncTurnkeyWallets(tradingAccountId: string, userId: string) {
    if (!this.turnkeyWallets.isConfigured()) {
      throw new ServiceUnavailableException(
        'Turnkey is not configured. Set TURNKEY_API_PUBLIC_KEY, TURNKEY_API_PRIVATE_KEY, and TURNKEY_ORGANIZATION_ID.',
      );
    }

    const provisioned = await this.turnkeyWallets.ensureUserWallet(userId);
    for (const row of provisioned.addresses) {
      const conflicts = await this.prisma.tradingWallet.findMany({
        where: {
          chain: row.chain,
          address: row.address,
          tradingAccountId: { not: tradingAccountId },
        },
      });
      if (conflicts.length > 0) {
        throw new ForbiddenException(
          `Wallet ${row.chain}:${row.address.slice(0, 8)}… is already bound to another SIC account.`,
        );
      }

      await this.prisma.tradingWallet.upsert({
        where: {
          tradingAccountId_chain_address: {
            tradingAccountId,
            chain: row.chain,
            address: row.address,
          },
        },
        create: {
          tradingAccountId,
          chain: row.chain,
          address: row.address,
          isPrimary: true,
        },
        update: { isPrimary: true },
      });
    }

    await this.prisma.tradingAccount.update({
      where: { id: tradingAccountId },
      data: {
        provider: ExecutionProviderEnum.SELF_CUSTODY,
        turnkeySubOrgId: provisioned.organizationId,
        turnkeyWalletId: provisioned.walletId,
        providerAccountRef: `turnkey:${provisioned.walletId}`,
      },
    });

    return provisioned;
  }
  private walletForChain(
    account: { wallets: Array<{ chain: string; address: string }> },
    chain: string,
  ) {
    return account.wallets.find((w) => w.chain === chain) ?? account.wallets[0];
  }

  private walletExact(
    account: { wallets: Array<{ chain: string; address: string }> },
    chain: string,
  ) {
    const key = this.normalizeTradeChainId(chain);
    return account.wallets.find((w) => w.chain === key) ?? null;
  }

  private normalizeTradeChainId(chain: string): string {
    const c = chain.trim().toLowerCase();
    if (c === 'solana' || c === 'sol') return 'sol';
    if (c === 'ethereum' || c === 'mainnet') return 'eth';
    if (c === 'binance' || c === 'bnb' || c === 'bnb-chain') return 'bsc';
    if (c === 'rh' || c === 'hood' || c === 'robinhood-chain') return 'robinhood';
    return c;
  }

  private tradeChainAliases(chain: string): string[] {
    const key = this.normalizeTradeChainId(chain);
    if (key === 'sol') return ['sol', 'solana'];
    if (key === 'eth') return ['eth', 'ethereum'];
    if (key === 'bsc') return ['bsc', 'bnb', 'binance'];
    if (key === 'robinhood') return ['robinhood', 'rh', 'hood'];
    return [key];
  }

  /** EVM: lowercase. Solana: trim only (base58 is case-sensitive). */
  private normalizeWithdrawAddress(chain: string, address: string): string {
    const trimmed = address.trim();
    if (!trimmed) return '';
    const key = this.normalizeTradeChainId(chain);
    if (key === 'sol') return trimmed;
    if (trimmed.startsWith('0x') || isTradeLaunchEvmChain(key)) {
      return trimmed.toLowerCase();
    }
    return trimmed;
  }

  private async findActiveWithdrawWhitelist(
    tradingAccountId: string,
    chain: string,
    destination: string,
  ) {
    const aliases = this.tradeChainAliases(chain);
    const dest = this.normalizeWithdrawAddress(chain, destination);
    if (!dest) return null;

    const candidates = await this.prisma.withdrawWhitelistAddress.findMany({
      where: {
        tradingAccountId,
        chain: { in: aliases },
        status: {
          in: [WithdrawWhitelistStatus.ACTIVE, WithdrawWhitelistStatus.PENDING_COOLDOWN],
        },
      },
    });

    const match = candidates.find((row) => {
      const stored = this.normalizeWithdrawAddress(row.chain, row.address);
      return stored === dest;
    });
    if (!match) return null;

    // No cooldown UX yet — promote pending rows so allowlisted destinations work.
    if (match.status === WithdrawWhitelistStatus.PENDING_COOLDOWN) {
      return this.prisma.withdrawWhitelistAddress.update({
        where: { id: match.id },
        data: {
          status: WithdrawWhitelistStatus.ACTIVE,
          activatedAt: match.activatedAt ?? new Date(),
          chain: this.normalizeTradeChainId(match.chain),
          address: this.normalizeWithdrawAddress(match.chain, match.address),
        },
      });
    }
    return match;
  }
  private async syncGmgnWallets(tradingAccountId: string, userId: string) {
    if (!this.gmgn.isConfigured()) return [];
    try {
      const info = await this.gmgn.fetchUserInfo();
      const addresses = this.gmgn.extractWalletAddresses(info);
      if (addresses.length === 0) return [];
      // GMGN OpenAPI binds wallets to the platform API key — not to SIC users.
      // Never attach the same on-chain address to more than one SIC trading account.
      const conflicts = await this.prisma.tradingWallet.findMany({
        where: {
          OR: addresses.map((a) => ({ chain: a.chain, address: a.address })),
          tradingAccountId: { not: tradingAccountId },
        },
        include: { tradingAccount: { select: { userId: true, id: true } } },
      });
      if (conflicts.length > 0) {
        const ownerIds = [...new Set(conflicts.map((c) => c.tradingAccount.userId))];
        throw new ForbiddenException(
          `This GMGN API key’s wallets are already bound to another SIC account (${ownerIds
            .map((id) => id.slice(0, 8))
            .join(', ')}…). ` +
            `One GMGN API key = one wallet set. Per-user custody is not enabled yet — ` +
            `do not enable Trade for multiple users on the same GMGN key.`,
        );
      }
      for (const row of addresses) {
        await this.prisma.tradingWallet.upsert({
          where: {
            tradingAccountId_chain_address: {
              tradingAccountId,
              chain: row.chain,
              address: row.address,
            },
          },
          create: {
            tradingAccountId,
            chain: row.chain,
            address: row.address,
            isPrimary: true,
          },
          update: { isPrimary: true },
        });
      }
      await this.prisma.tradingAccount.update({
        where: { id: tradingAccountId },
        data: {
          providerAccountRef: `gmgn-platform-key:${userId.slice(0, 8)}`,
        },
      });
      return addresses;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      return [];
    }
  }
  /**
   * Detach shared GMGN wallets from every trading account except the earliest owner.
   * Emergency fix for the single-API-key / multi-user bug.
   */
  async quarantineSharedGmgnWallets() {
    const wallets = await this.prisma.tradingWallet.findMany({
      include: { tradingAccount: { select: { id: true, userId: true, createdAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const byAddress = new Map<string, typeof wallets>();
    for (const w of wallets) {
      const list = byAddress.get(w.address) ?? [];
      list.push(w);
      byAddress.set(w.address, list);
    }
    let detached = 0;
    const keepAccountIds = new Set<string>();
    for (const [, rows] of byAddress) {
      if (rows.length < 2) {
        keepAccountIds.add(rows[0]!.tradingAccountId);
        continue;
      }
      // Keep the earliest trading account that received this address
      const sorted = [...rows].sort(
        (a, b) => a.tradingAccount.createdAt.getTime() - b.tradingAccount.createdAt.getTime(),
      );
      const keeper = sorted[0]!;
      keepAccountIds.add(keeper.tradingAccountId);
      for (const dup of sorted.slice(1)) {
        await this.prisma.tradingWallet.delete({ where: { id: dup.id } });
        detached += 1;
        await this.prisma.tradingAccount.update({
          where: { id: dup.tradingAccountId },
          data: { status: TradingAccountStatus.SUSPENDED },
        });
        await this.recordAudit(
          dup.tradingAccount.userId,
          'trading_account',
          dup.tradingAccountId,
          'quarantine_shared_wallet',
          { address: dup.address, keptAccountId: keeper.tradingAccountId },
        );
      }
    }
    return { detached, keepAccountIds: [...keepAccountIds] };
  }
  private async loadAccountRailSafe(account: {
    id: string;
    turnkeySubOrgId?: string | null;
    wallets: Array<{ chain: string; address: string }>;
  }) {
    try {
      return await Promise.race([
        this.loadAccountRail(account),
        new Promise<{ balances: unknown[]; openOrders: unknown[]; copyTasks: unknown[] }>(
          (_, reject) => {
            setTimeout(() => reject(new Error('account rail timeout')), 20_000);
          },
        ),
      ]);
    } catch (error) {
      this.logger.warn(
        `Account rail degraded: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      const copyTasks = await this.prisma.copyTradeTask
        .findMany({
          where: { tradingAccountId: account.id, status: { in: ['ARMED', 'PAUSED'] } },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
        .catch(() => []);
      return { balances: [], openOrders: [], copyTasks };
    }
  }

  private async loadAccountRail(account: {
    id: string;
    turnkeySubOrgId?: string | null;
    wallets: Array<{ chain: string; address: string }>;
  }) {
    const copyTasks = await this.prisma.copyTradeTask.findMany({
      where: { tradingAccountId: account.id, status: { in: ['ARMED', 'PAUSED'] } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    const balances: unknown[] = [];
    const openOrders: unknown[] = [];
    const useGmgnHoldings = !isTurnkeyLifiLane() && this.gmgn.canExecute();
    const useTurnkey = isTurnkeyLifiLane();
    for (const wallet of account.wallets.filter((w) => isTradeLaunchChain(w.chain)).slice(0, 8)) {
      try {
        let normalized: TradeHolding[] = [];
        if (useGmgnHoldings) {
          const holdings = await this.gmgn.fetchWalletHoldings(wallet.chain, wallet.address);
          normalized = this.gmgn.normalizeHoldings(holdings);
        }
        if (wallet.chain === 'sol') {
          const solPortfolio = await this.fetchSolPortfolio(wallet.address);
          if (solPortfolio.length > 0) {
            normalized = this.mergeHoldings(normalized, solPortfolio);
          }
        }
        if (isTradeLaunchEvmChain(wallet.chain)) {
          const fillMints = await this.prisma.executionOrder.findMany({
            where: {
              tradingAccountId: account.id,
              chain: wallet.chain,
              status: {
                in: [ExecutionOrderStatus.FILLED, ExecutionOrderStatus.OPEN],
              },
            },
            select: { baseToken: true, quoteToken: true, feeBreakdown: true },
            take: 100,
            orderBy: { updatedAt: 'desc' },
          });
          const extras: string[] = [];
          for (const f of fillMints) {
            for (const m of [f.baseToken, f.quoteToken]) {
              if (m) extras.push(m);
            }
            const meta = (f.feeBreakdown ?? {}) as { inputMint?: string; outputMint?: string };
            if (meta.inputMint) extras.push(meta.inputMint);
            if (meta.outputMint) extras.push(meta.outputMint);
          }
          const evmPortfolio = await this.fetchEvmPortfolio(
            wallet.chain,
            wallet.address,
            extras,
          );
          if (evmPortfolio.length > 0) {
            normalized = this.mergeHoldings(normalized, evmPortfolio);
          }
        }
        normalized = await this.enrichHoldings(wallet.chain, normalized);
        normalized.sort((a, b) => (this.holdingUsd(b) ?? -1) - (this.holdingUsd(a) ?? -1));
        const totalUsd = normalized.reduce((sum, h) => sum + (this.holdingUsd(h) ?? 0), 0);
        balances.push({
          chain: wallet.chain,
          wallet: wallet.address,
          holdings: normalized,
          totalUsd: totalUsd > 0 ? Number(totalUsd.toFixed(4)) : undefined,
        });
      } catch {
        // ignore per-wallet failures
      }
      if (useGmgnHoldings) {
        try {
          const limits = await this.gmgn.fetchStrategyOrders(wallet.chain, 'LimitOrder');
          const strategies = await this.gmgn.fetchStrategyOrders(wallet.chain, 'STMix');
          openOrders.push(
            ...this.gmgn.extractStrategyOrders(limits as Record<string, unknown> | null),
            ...this.gmgn.extractStrategyOrders(strategies as Record<string, unknown> | null),
          );
        } catch {
          // ignore
        }
      }
      if (
        useTurnkey &&
        wallet.chain === 'sol' &&
        this.jupiterTrigger.isConfigured() &&
        this.lifiTurnkey.canExecute()
      ) {
        try {
          const orgId =
            account.turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            '';
          const orders = await this.jupiterTrigger.listActiveOrders({
            organizationId: orgId,
            walletPubkey: wallet.address,
            limit: 20,
          });
          for (const o of orders) {
            openOrders.push({
              order_id: o.id,
              id: o.id,
              chain: 'sol',
              status: o.orderState,
              sub_order_type: o.orderType ?? 'oco',
              base_token: o.inputMint,
              check_price:
                o.tpPriceUsd != null && o.slPriceUsd != null
                  ? `TP $${o.tpPriceUsd} / SL $${o.slPriceUsd}`
                  : o.triggerPriceUsd != null
                    ? String(o.triggerPriceUsd)
                    : undefined,
              amount_in: o.remainingInputAmount ?? o.initialInputAmount,
              provider: 'jupiter_trigger',
            });
          }
        } catch {
          // ignore Trigger list failures
        }
      }
    }

    if (useTurnkey) {
      try {
        const localOpen = await this.prisma.executionOrder.findMany({
          where: {
            tradingAccountId: account.id,
            chain: { in: [...TRADE_LAUNCH_EVM_CHAINS] },
            kind: ExecutionOrderKind.STRATEGY,
            status: ExecutionOrderStatus.OPEN,
            strategies: {
              some: {
                status: 'open',
                subOrderType: { in: ['local_oco', 'local_limit_buy', 'local_limit_sell'] },
              },
            },
          },
          include: { strategies: { where: { status: 'open' }, take: 1 } },
          take: 40,
          orderBy: { createdAt: 'desc' },
        });
        for (const o of localOpen) {
          const strategy = o.strategies[0];
          const params = (strategy?.params ?? {}) as {
            tpPriceUsd?: number;
            slPriceUsd?: number;
            triggerPriceUsd?: number;
          };
          const sub = strategy?.subOrderType ?? 'local_oco';
          const orderId = o.providerOrderId ?? o.id;
          openOrders.push({
            order_id: orderId,
            id: orderId,
            chain: o.chain,
            status: 'OPEN',
            sub_order_type: sub,
            base_token: o.baseToken,
            check_price:
              sub === 'local_oco' && params.tpPriceUsd != null && params.slPriceUsd != null
                ? `TP $${params.tpPriceUsd} / SL $${params.slPriceUsd}`
                : params.triggerPriceUsd != null
                  ? `$${params.triggerPriceUsd}`
                  : undefined,
            amount_in: o.amountIn,
            provider: sub === 'local_oco' ? 'sic_local_oco' : 'sic_local_limit',
          });
        }
      } catch {
        // ignore local OCO list failures
      }
    }

    return { balances, openOrders, copyTasks };
  }
  private async ensureLaunchWalletsSynced(account: {
    id: string;
    userId: string;
    status: TradingAccountStatus;
    provider: ExecutionProviderEnum;
    turnkeyWalletId: string | null;
    wallets: Array<{ chain: string; address: string }>;
    withdrawWhitelist?: Array<{
      id: string;
      chain: string;
      address: string;
      label: string | null;
      status: WithdrawWhitelistStatus;
    }>;
  }) {
    if (!isTurnkeyLifiLane()) return account;
    if (account.status !== TradingAccountStatus.ACTIVE) return account;
    if (!account.turnkeyWalletId && account.provider !== ExecutionProviderEnum.SELF_CUSTODY) {
      return account;
    }
    const have = new Set(account.wallets.map((w) => w.chain.toLowerCase()));
    const missing = (['sol', 'robinhood', 'eth', 'bsc'] as const).some((c) => !have.has(c));
    if (!missing) return account;
    await this.syncTurnkeyWallets(account.id, account.userId);
    return this.prisma.tradingAccount.findUniqueOrThrow({
      where: { id: account.id },
      include: { wallets: true, withdrawWhitelist: true },
    });
  }

  async bootstrap(userId: string, role: string) {
    await this.assertTradeEnabled(userId, role);
    const [session, accountRaw] = await Promise.all([
      this.ensureSession(userId),
      this.ensureTradingAccount(userId),
    ]);
    const account = await this.ensureLaunchWalletsSynced(accountRaw);
    const rail = await this.loadAccountRailSafe(account);
    return {
      enabled: true,
      executionProvider: isTurnkeyLifiLane() ? 'turnkey_lifi' : 'gmgn',
      turnkeyConfigured: this.turnkeyWallets.isConfigured(),
      jupiterConfigured: this.lifiTurnkey.isJupiterConfigured(),
      lifiConfigured: this.lifiTurnkey.isLifiConfigured(),
      gmgnConfigured: this.gmgn.isConfigured(),
      gmgnCanExecute: this.gmgn.canExecute(),
      gmgnHandoffUrl: GMGN_WITHDRAW_HANDOFF_URL,
      chainMatrix: TRADE_CHAIN_MATRIX,
      session: {
        id: session.id,
        messages: session.messages,
        updatedAt: session.updatedAt,
      },
      account: {
        id: account.id,
        provider: account.provider,
        status: account.status,
        wallets: account.wallets.filter((w) => isTradeLaunchChain(w.chain)),
        withdrawWhitelist: (account.withdrawWhitelist ?? [])
          .filter((w) => w.status !== WithdrawWhitelistStatus.REMOVED)
          .map((w) => ({
            id: w.id,
            chain: w.chain,
            address: w.address,
            label: w.label,
            status: w.status,
          })),
      },
      rail,
    };
  }

  /**
   * Live Solana positions: wallet qty + avg cost from SIC fills + DexTools mark.
   */
  async listPositions(userId: string, role: string, chainHint = 'sol') {
    await this.assertTradeEnabled(userId, role);
    const account = await this.ensureTradingAccount(userId);
    const chain = (chainHint || 'sol').toLowerCase();
    const chainAliases =
      chain === 'sol' || chain === 'solana'
        ? ['sol', 'solana']
        : [chain];
    const wallet = this.walletExact(account, chain);
    if (!wallet) {
      return {
        chain,
        wallet: null,
        updatedAt: new Date().toISOString(),
        cash: [],
        positions: [],
        totals: {
          positionsValueUsd: 0,
          costUsd: 0,
          unrealizedUsd: null as number | null,
          unrealizedPct: null as number | null,
        },
      };
    }

    const fills = await this.prisma.executionOrder.findMany({
      where: {
        tradingAccountId: account.id,
        chain: { in: chainAliases },
        status: ExecutionOrderStatus.FILLED,
        kind: { in: [ExecutionOrderKind.MARKET, ExecutionOrderKind.COPY_MIRROR] },
      },
      orderBy: { filledAt: 'asc' },
      take: 500,
    });

    const fillMints: string[] = [];
    for (const fill of fills) {
      const meta = (fill.feeBreakdown ?? {}) as { inputMint?: string; outputMint?: string };
      for (const m of [meta.inputMint, meta.outputMint, fill.baseToken, fill.quoteToken]) {
        const addr = String(m ?? '').trim();
        if (addr) fillMints.push(addr);
      }
    }

    let holdings: TradeHolding[];
    if (chain === 'sol' || chain === 'solana') {
      holdings = await this.fetchSolPortfolio(wallet.address);
      holdings = await this.enrichHoldings('sol', holdings);
    } else {
      holdings = await this.fetchEvmPortfolio(chain, wallet.address, fillMints);
      holdings = await this.enrichHoldings(chain, holdings);
    }

    type Lot = { qty: number; costUsd: number };
    const lots = new Map<string, Lot>();

    const applyBuy = (mint: string, qty: number, costUsd: number) => {
      if (!(qty > 0) || !(costUsd >= 0)) return;
      const key = mint.toLowerCase().startsWith('0x') ? mint.toLowerCase() : mint;
      const cur = lots.get(key) ?? { qty: 0, costUsd: 0 };
      lots.set(key, { qty: cur.qty + qty, costUsd: cur.costUsd + costUsd });
    };
    const applySell = (mint: string, qty: number) => {
      if (!(qty > 0)) return;
      const key = mint.toLowerCase().startsWith('0x') ? mint.toLowerCase() : mint;
      const cur = lots.get(key);
      if (!cur || cur.qty <= 0) return;
      const sellQty = Math.min(qty, cur.qty);
      const avg = cur.costUsd / cur.qty;
      const nextQty = cur.qty - sellQty;
      const nextCost = avg * nextQty;
      if (nextQty <= 1e-12) lots.delete(key);
      else lots.set(key, { qty: nextQty, costUsd: nextCost });
    };

    for (const fill of fills) {
      const meta = (fill.feeBreakdown ?? {}) as {
        inputMint?: string;
        outputMint?: string;
        inputAmountRaw?: string;
        outputAmountRaw?: string;
        inputUi?: number;
        outputUi?: number;
        costUsd?: number | null;
        side?: string;
      };
      const inputMint = String(meta.inputMint ?? fill.baseToken ?? '');
      const outputMint = String(meta.outputMint ?? fill.quoteToken ?? '');
      if (!inputMint || !outputMint) continue;

      const inputUi =
        typeof meta.inputUi === 'number'
          ? meta.inputUi
          : rawAmountToUi(
              meta.inputAmountRaw ?? fill.amountIn,
              resolveTokenMeta(inputMint, chain).decimals,
            );
      const outputUi =
        typeof meta.outputUi === 'number'
          ? meta.outputUi
          : rawAmountToUi(
              meta.outputAmountRaw ?? fill.amountOut,
              resolveTokenMeta(outputMint, chain).decimals,
            );
      const costUsd =
        meta.costUsd != null && Number.isFinite(Number(meta.costUsd))
          ? Number(meta.costUsd)
          : null;

      const side =
        meta.side ??
        (isCashMint(inputMint) && !isCashMint(outputMint)
          ? 'buy'
          : !isCashMint(inputMint) && isCashMint(outputMint)
            ? 'sell'
            : 'swap');

      if (side === 'buy' && !isCashMint(outputMint)) {
        applyBuy(outputMint, outputUi, costUsd ?? 0);
      } else if (side === 'sell' && !isCashMint(inputMint)) {
        applySell(inputMint, inputUi);
      } else if (!isCashMint(outputMint) && isCashMint(inputMint)) {
        applyBuy(outputMint, outputUi, costUsd ?? 0);
      } else if (!isCashMint(inputMint) && isCashMint(outputMint)) {
        applySell(inputMint, inputUi);
      }
    }

    const cash: Array<{
      symbol: string;
      mint: string;
      qty: number;
      valueUsd: number | null;
      logo?: string;
      priceUsd?: number;
    }> = [];
    const positions: Array<{
      mint: string;
      symbol: string;
      name?: string;
      logo?: string;
      qty: number;
      avgEntryUsd: number | null;
      markUsd: number | null;
      valueUsd: number | null;
      costUsd: number | null;
      unrealizedUsd: number | null;
      unrealizedPct: number | null;
      basis: 'avg_cost' | 'mark_only';
    }> = [];

    for (const h of holdings) {
      const mint =
        h.address ||
        (String(h.symbol).toUpperCase() === 'SOL'
          ? PNL_SOL_MINT
          : String(h.symbol).toUpperCase() === 'ETH'
            ? EVM_NATIVE
            : '');
      if (!mint) continue;
      const lotKey = mint.toLowerCase().startsWith('0x') ? mint.toLowerCase() : mint;
      const qty = Number(h.balance);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const markUsd = h.priceUsd ?? null;
      const valueUsd =
        h.usdValue != null
          ? Number(h.usdValue)
          : markUsd != null
            ? markUsd * qty
            : null;

      if (isCashMint(mint)) {
        cash.push({
          symbol:
            h.symbol ||
            (isSolMint(mint)
              ? 'SOL'
              : isEvmNative(mint)
                ? 'ETH'
                : isStableMint(mint)
                  ? 'USDC'
                  : 'CASH'),
          mint,
          qty,
          valueUsd,
          logo: h.logo,
          priceUsd: markUsd ?? undefined,
        });
        continue;
      }

      const lot = lots.get(lotKey);
      const hasCost = lot && lot.costUsd > 0 && lot.qty > 0;
      let costUsd: number | null = null;
      let avgEntryUsd: number | null = null;
      if (hasCost && lot) {
        const scale = Math.min(1, qty / lot.qty);
        costUsd = Number((lot.costUsd * scale).toFixed(6));
        avgEntryUsd = Number((lot.costUsd / lot.qty).toFixed(10));
      }

      let unrealizedUsd: number | null = null;
      let unrealizedPct: number | null = null;
      if (costUsd != null && valueUsd != null && costUsd > 0) {
        unrealizedUsd = Number((valueUsd - costUsd).toFixed(4));
        unrealizedPct = Number((((valueUsd - costUsd) / costUsd) * 100).toFixed(2));
      }

      positions.push({
        mint,
        symbol: h.symbol || resolveTokenMeta(mint, chain).symbol,
        name: h.name,
        logo: h.logo,
        qty,
        avgEntryUsd,
        markUsd,
        valueUsd,
        costUsd,
        unrealizedUsd,
        unrealizedPct,
        basis: costUsd != null && costUsd > 0 ? 'avg_cost' : 'mark_only',
      });
    }

    positions.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

    const positionsValueUsd = positions.reduce((s, p) => s + (p.valueUsd ?? 0), 0);
    const costTotal = positions.reduce(
      (s, p) => s + (p.basis === 'avg_cost' && p.costUsd != null ? p.costUsd : 0),
      0,
    );
    const unrealizedParts = positions.filter((p) => p.unrealizedUsd != null);
    const unrealizedUsd =
      unrealizedParts.length > 0
        ? Number(unrealizedParts.reduce((s, p) => s + (p.unrealizedUsd ?? 0), 0).toFixed(4))
        : null;
    const unrealizedPct =
      unrealizedUsd != null && costTotal > 0
        ? Number(((unrealizedUsd / costTotal) * 100).toFixed(2))
        : null;

    return {
      chain: chain === 'solana' ? 'sol' : chain,
      wallet: wallet.address,
      updatedAt: new Date().toISOString(),
      cash,
      positions,
      totals: {
        positionsValueUsd: Number(positionsValueUsd.toFixed(4)),
        costUsd: Number(costTotal.toFixed(4)),
        unrealizedUsd,
        unrealizedPct,
      },
    };
  }

  async getDepositAddresses(userId: string, role: string) {
    await this.assertTradeEnabled(userId, role);
    const account = await this.ensureTradingAccount(userId);
    return {
      wallets: account.wallets
        .filter((w) => isTradeLaunchChain(w.chain))
        .map((w) => ({
          chain: w.chain,
          address: w.address,
          label: w.label,
          capability: getChainCapability(w.chain),
        })),
      disclaimer: isTurnkeyLifiLane()
        ? 'Funds deposit to your SIC trading wallet. Send only supported assets on the correct network.'
        : 'Funds deposit to your SIC trading wallet. Send only supported assets on the correct network.',
    };
  }
  async enableTrading(userId: string, role: string) {
    await this.assertTradeEnabled(userId, role);
    const account = await this.ensureTradingAccount(userId);
    const onTurnkeyLane = isTurnkeyLifiLane();
    const needsTurnkeyMigration =
      onTurnkeyLane &&
      (account.provider !== ExecutionProviderEnum.SELF_CUSTODY ||
        !account.turnkeyWalletId ||
        account.status === TradingAccountStatus.SUSPENDED);

    const launchChains = new Set(account.wallets.map((w) => w.chain.toLowerCase()));
    const missingLaunchWallets =
      onTurnkeyLane &&
      account.status === TradingAccountStatus.ACTIVE &&
      account.wallets.length > 0 &&
      (['sol', 'robinhood', 'eth', 'bsc'] as const).some((c) => !launchChains.has(c));

    if (
      !needsTurnkeyMigration &&
      account.status === TradingAccountStatus.ACTIVE &&
      account.wallets.length > 0 &&
      !missingLaunchWallets
    ) {
      return { account, alreadyActive: true };
    }

    if (onTurnkeyLane) {
      if (needsTurnkeyMigration && account.wallets.length > 0) {
        await this.prisma.tradingWallet.deleteMany({ where: { tradingAccountId: account.id } });
      }
      await this.syncTurnkeyWallets(account.id, userId);
    } else {
      await this.syncGmgnWallets(account.id, userId);
    }
    const updated = await this.prisma.tradingAccount.update({
      where: { id: account.id },
      data: {
        status: TradingAccountStatus.ACTIVE,
        provider: onTurnkeyLane
          ? ExecutionProviderEnum.SELF_CUSTODY
          : ExecutionProviderEnum.GMGN,
      },
      include: { wallets: true },
    });
    await this.recordAudit(userId, 'trading_account', updated.id, 'enable', {
      provider: updated.provider,
      walletCount: updated.wallets.length,
      lane: isTurnkeyLifiLane() ? 'turnkey_lifi' : 'gmgn',
      backfill: missingLaunchWallets || undefined,
    });
    return { account: updated, alreadyActive: false };
  }
  async sendMessage(userId: string, role: string, dto: SendTradeMessageDto) {
    await this.assertTradeEnabled(userId, role);
    const session = await this.ensureSession(userId);
    const account = await this.ensureTradingAccount(userId);
    const userMessage = await this.prisma.tradeMessage.create({
      data: {
        sessionId: session.id,
        role: MessageRole.USER,
        content: dto.content.trim(),
        metadata: dto.chain ? { chain: dto.chain } : Prisma.JsonNull,
      },
    });
    const reply = await this.buildAssistantReply({
      content: dto.content,
      chain: dto.chain,
      account,
      userId,
    });
    const assistantMessage = await this.prisma.tradeMessage.create({
      data: {
        sessionId: session.id,
        role: MessageRole.ASSISTANT,
        content: reply.content,
        metadata: reply.metadata ? (reply.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
    if ('confirmToken' in reply && reply.confirmToken) {
      await this.prisma.tradeConfirmToken.create({
        data: {
          userId,
          messageId: assistantMessage.id,
          confirmId: reply.confirmToken.confirmId,
          payload: reply.confirmToken.payload as Prisma.InputJsonValue,
          expiresAt: reply.confirmToken.expiresAt,
        },
      });
    }
    await this.prisma.tradeSession.update({
      where: { id: session.id },
      data: { updatedAt: new Date() },
    });
    return { userMessage, assistantMessage };
  }
  async confirmAction(userId: string, role: string, dto: ConfirmTradeActionDto) {
    await this.assertTradeEnabled(userId, role);
    const session = await this.ensureSession(userId);
    const account = await this.ensureTradingAccount(userId);
    const message = await this.prisma.tradeMessage.findFirst({
      where: { id: dto.messageId, sessionId: session.id },
    });
    if (!message) throw new NotFoundException('Trade message not found');
    const tokenRow = await this.prisma.tradeConfirmToken.findFirst({
      where: {
        confirmId: dto.confirmId,
        userId,
      },
    });
    if (!tokenRow) {
      throw new ForbiddenException(
        'Confirm token not found. Request a fresh quote and confirm again.',
      );
    }
    if (tokenRow.messageId !== dto.messageId) {
      this.logger.warn(
        `Confirm messageId mismatch for ${dto.confirmId}: card=${dto.messageId} token=${tokenRow.messageId}`,
      );
    }
    if (tokenRow.usedAt) {
      throw new ForbiddenException('This quote was already confirmed.');
    }
    if (tokenRow.expiresAt <= new Date()) {
      throw new ForbiddenException(
        'Quote expired. Ask for a new quote and confirm within 90 seconds.',
      );
    }
    const token = tokenRow;
    const useLifi = isTurnkeyLifiLane();
    if (useLifi) {
      if (!this.lifiTurnkey.canExecute()) {
        throw new ServiceUnavailableException('Trade execution is not configured on this server.');
      }
    } else if (!this.gmgn.canExecute()) {
      throw new ServiceUnavailableException('Trade execution is not configured on this server.');
    }
    const payload = token.payload as ConfirmPayload;
    let result: Record<string, unknown> = {};
    let orderId: string | undefined;
    let assistantContent: string;
    let card: Record<string, unknown>;
    switch (payload.kind) {
      case 'market_swap':
        if (!payload.swap) throw new ServiceUnavailableException('Invalid swap payload.');
        if (useLifi) {
          const orgId =
            payload.organizationId ||
            (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            '';
          const exec = await this.lifiTurnkey.executeQuotedSwap({
            chain: String(payload.swap.chain ?? 'sol'),
            fromAddress: String(payload.swap.from ?? ''),
            organizationId: orgId,
            lifiQuote: (payload.lifiQuote || {}) as Record<string, unknown>,
          });
          result = { hash: exec.hash, order_id: exec.hash };
        } else {
          result = (await this.gmgn.executeSwap(payload.swap)) as Record<string, unknown>;
        }
        orderId = String(result.order_id ?? result.hash ?? '');
        const swapChain = String(payload.swap.chain ?? 'sol');
        const quoteMeta = payload.quote as
          | { estimatedOutput?: string; outputToken?: string; inputToken?: string }
          | undefined;
        const inputMint = String(
          payload.swap.input_token ?? quoteMeta?.inputToken ?? '',
        );
        const outputMint = String(
          payload.swap.output_token ?? quoteMeta?.outputToken ?? '',
        );
        const inputAmountRaw = String(
          payload.swap.amount ?? payload.swap.input_amount ?? '',
        );
        const outputAmountRaw = quoteMeta?.estimatedOutput
          ? String(quoteMeta.estimatedOutput)
          : undefined;
        const fillMeta = await buildSwapFillBreakdown({
          dextools: this.dextools,
          chain: swapChain,
          inputMint,
          outputMint,
          inputAmountRaw,
          outputAmountRaw,
        });
        const filledOrder = await this.prisma.executionOrder.create({
          data: {
            userId,
            tradingAccountId: account.id,
            provider: useLifi
              ? ExecutionProviderEnum.SELF_CUSTODY
              : ExecutionProviderEnum.GMGN,
            chain: swapChain,
            kind: ExecutionOrderKind.MARKET,
            side: fillMeta.side,
            baseToken: inputMint,
            quoteToken: outputMint,
            amountIn: inputAmountRaw,
            amountOut: outputAmountRaw,
            providerOrderId: orderId,
            status: ExecutionOrderStatus.FILLED,
            feeBreakdown: fillMeta as unknown as Prisma.InputJsonValue,
            txHashes: result.hash ? [String(result.hash)] : [],
            tradeSessionId: session.id,
            submittedAt: new Date(),
            filledAt: new Date(),
          },
        });
        emitExecutionFilled(filledOrder);
        await this.recordAudit(userId, 'execution_order', orderId, 'confirm_swap', {
          confirmId: dto.confirmId,
          providerOrderId: orderId,
        });
        const paidDisplay = formatRawTokenAmount(inputAmountRaw, inputMint, swapChain);
        const receivedDisplay = formatRawTokenAmount(
          outputAmountRaw,
          outputMint,
          swapChain,
        );
        assistantContent = result.hash
          ? 'Swap submitted on-chain. Details below.'
          : 'Swap submitted. Details below.';
        card = {
          kind: 'market_swap',
          status: 'submitted',
          chain: swapChain,
          orderId,
          txHash: result.hash,
          inputToken: inputMint,
          outputToken: outputMint,
          inputAmountDisplay: paidDisplay,
          estimatedOutput: receivedDisplay,
          title: 'Swap submitted',
          body: receivedDisplay
            ? `Routed ${paidDisplay ?? 'input'} → ${receivedDisplay}`
            : 'Transaction submitted.',
        };
        break;
      case 'strategy_create': {
        if (useLifi) {
          if (payload.localLimit) {
            const local = payload.localLimit;
            const strategyOrderId = randomUUID();
            const execOrder = await this.prisma.executionOrder.create({
              data: {
                userId,
                tradingAccountId: account.id,
                provider: ExecutionProviderEnum.SELF_CUSTODY,
                chain: String(local.chain || 'robinhood'),
                kind: ExecutionOrderKind.STRATEGY,
                side: local.subOrderType === 'local_limit_buy' ? 'limit_buy' : 'limit_sell',
                baseToken: String(local.inputMint),
                quoteToken: String(local.outputMint || LIFI_NATIVE_TOKEN),
                amountIn: String(local.inputAmount),
                providerOrderId: strategyOrderId,
                status: ExecutionOrderStatus.OPEN,
                tradeSessionId: session.id,
                submittedAt: new Date(),
              },
            });
            await this.prisma.executionStrategy.create({
              data: {
                executionOrderId: execOrder.id,
                providerStrategyId: strategyOrderId,
                orderType: 'limit_order',
                subOrderType: local.subOrderType,
                params: {
                  ...local,
                  organizationId:
                    payload.organizationId ||
                    (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
                    process.env.TURNKEY_ORGANIZATION_ID ||
                    undefined,
                } as Prisma.InputJsonValue,
                status: 'open',
              },
            });
            await this.recordAudit(userId, 'execution_strategy', execOrder.id, 'confirm_strategy', {
              confirmId: dto.confirmId,
              providerStrategyId: strategyOrderId,
              kind: local.subOrderType,
            });
            result = { id: strategyOrderId };
            const sideLabel =
              local.subOrderType === 'local_limit_buy' ? 'Limit buy' : 'Limit sell';
            const chainLabel =
              getChainCapability(String(local.chain))?.label ?? String(local.chain);
            assistantContent = `${sideLabel} armed on ${chainLabel} at $${local.triggerPriceUsd}. ID \`${strategyOrderId.slice(0, 8)}\`.`;
            card = {
              kind: 'strategy_create',
              status: 'open',
              chain: String(local.chain || 'eth'),
              strategyOrderId,
              orderId: strategyOrderId,
              title: `${sideLabel} armed`,
              body: `Trigger $${local.triggerPriceUsd}`,
            };
            break;
          }
          if (payload.localOco) {
            const local = payload.localOco;
            const strategyOrderId = randomUUID();
            const execOrder = await this.prisma.executionOrder.create({
              data: {
                userId,
                tradingAccountId: account.id,
                provider: ExecutionProviderEnum.SELF_CUSTODY,
                chain: String(local.chain || 'robinhood'),
                kind: ExecutionOrderKind.STRATEGY,
                side: 'oco_tp_sl',
                baseToken: String(local.inputMint),
                quoteToken: String(local.outputMint || LIFI_NATIVE_TOKEN),
                amountIn: String(local.inputAmount),
                providerOrderId: strategyOrderId,
                status: ExecutionOrderStatus.OPEN,
                tradeSessionId: session.id,
                submittedAt: new Date(),
              },
            });
            await this.prisma.executionStrategy.create({
              data: {
                executionOrderId: execOrder.id,
                providerStrategyId: strategyOrderId,
                orderType: 'smart_trade',
                subOrderType: 'local_oco',
                params: {
                  ...local,
                  organizationId:
                    payload.organizationId ||
                    (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
                    process.env.TURNKEY_ORGANIZATION_ID ||
                    undefined,
                } as Prisma.InputJsonValue,
                status: 'open',
              },
            });
            await this.recordAudit(userId, 'execution_strategy', execOrder.id, 'confirm_strategy', {
              confirmId: dto.confirmId,
              providerStrategyId: strategyOrderId,
              kind: 'local_oco',
            });
            result = { id: strategyOrderId };
            const ocoChainLabel =
              getChainCapability(String(local.chain))?.label ?? String(local.chain);
            assistantContent = `TP/SL armed on ${ocoChainLabel}. ID \`${strategyOrderId.slice(0, 8)}\`. SIC watches price and sells when hit.`;
            card = {
              kind: 'strategy_create',
              status: 'open',
              chain: String(local.chain || 'robinhood'),
              strategyOrderId,
              orderId: strategyOrderId,
              title: 'TP/SL armed',
              body: `TP $${local.tpPriceUsd} · SL $${local.slPriceUsd}`,
            };
            break;
          }
          if (payload.triggerSingle) {
            const single = payload.triggerSingle;
            const orgId =
              payload.organizationId ||
              (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
              process.env.TURNKEY_ORGANIZATION_ID ||
              '';
            const created = await this.jupiterTrigger.createSingleOrder({
              organizationId: orgId,
              walletPubkey: String(single.walletPubkey),
              inputMint: String(single.inputMint),
              outputMint: String(single.outputMint),
              inputAmount: String(single.inputAmount),
              triggerMint: String(single.triggerMint),
              triggerCondition: single.triggerCondition,
              triggerPriceUsd: Number(single.triggerPriceUsd),
              slippageBps: Number(single.slippageBps ?? 100),
            });
            const strategyOrderId = created.id;
            const execOrder = await this.prisma.executionOrder.create({
              data: {
                userId,
                tradingAccountId: account.id,
                provider: ExecutionProviderEnum.SELF_CUSTODY,
                chain: 'sol',
                kind: ExecutionOrderKind.STRATEGY,
                side: single.triggerCondition === 'below' ? 'limit_buy' : 'limit_sell',
                baseToken: String(single.inputMint),
                quoteToken: String(single.outputMint),
                amountIn: String(single.inputAmount),
                providerOrderId: strategyOrderId,
                status: ExecutionOrderStatus.OPEN,
                txHashes: created.txSignature ? [created.txSignature] : [],
                tradeSessionId: session.id,
                submittedAt: new Date(),
              },
            });
            await this.prisma.executionStrategy.create({
              data: {
                executionOrderId: execOrder.id,
                providerStrategyId: strategyOrderId,
                orderType: 'limit_order',
                subOrderType: single.subOrderType ?? 'single',
                params: single as unknown as Prisma.InputJsonValue,
                status: 'open',
              },
            });
            await this.recordAudit(userId, 'execution_strategy', execOrder.id, 'confirm_strategy', {
              confirmId: dto.confirmId,
              providerStrategyId: strategyOrderId,
              kind: 'trigger_single',
            });
            result = { id: strategyOrderId, txSignature: created.txSignature };
            const sideLabel =
              single.triggerCondition === 'below' ? 'Limit buy' : 'Limit sell';
            assistantContent = `${sideLabel} placed at $${single.triggerPriceUsd}. ID \`${strategyOrderId}\`.`;
            card = {
              kind: 'strategy_create',
              status: 'open',
              chain: 'sol',
              strategyOrderId,
              orderId: strategyOrderId,
              txHash: created.txSignature,
              title: `${sideLabel} armed`,
              body: `Trigger $${single.triggerPriceUsd} (${single.triggerCondition})`,
            };
            break;
          }
          if (!payload.triggerOco) {
            throw new ServiceUnavailableException('Invalid strategy payload.');
          }
          const orgId =
            payload.organizationId ||
            (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            '';
          const created = await this.jupiterTrigger.createOcoOrder({
            organizationId: orgId,
            walletPubkey: String(payload.triggerOco.walletPubkey),
            inputMint: String(payload.triggerOco.inputMint),
            outputMint: String(payload.triggerOco.outputMint ?? JUPITER_USDC_MINT),
            inputAmount: String(payload.triggerOco.inputAmount),
            triggerMint: String(payload.triggerOco.triggerMint),
            tpPriceUsd: Number(payload.triggerOco.tpPriceUsd),
            slPriceUsd: Number(payload.triggerOco.slPriceUsd),
            slippageBps: Number(payload.triggerOco.slippageBps ?? 100),
          });
          const strategyOrderId = created.id;
          const execOrder = await this.prisma.executionOrder.create({
            data: {
              userId,
              tradingAccountId: account.id,
              provider: ExecutionProviderEnum.SELF_CUSTODY,
              chain: 'sol',
              kind: ExecutionOrderKind.STRATEGY,
              side: 'oco_tp_sl',
              baseToken: String(payload.triggerOco.inputMint),
              quoteToken: String(payload.triggerOco.outputMint ?? JUPITER_USDC_MINT),
              amountIn: String(payload.triggerOco.inputAmount),
              providerOrderId: strategyOrderId,
              status: ExecutionOrderStatus.OPEN,
              txHashes: created.txSignature ? [created.txSignature] : [],
              tradeSessionId: session.id,
              submittedAt: new Date(),
            },
          });
          await this.prisma.executionStrategy.create({
            data: {
              executionOrderId: execOrder.id,
              providerStrategyId: strategyOrderId,
              orderType: 'smart_trade',
              subOrderType: 'oco',
              params: payload.triggerOco as Prisma.InputJsonValue,
              status: 'open',
            },
          });
          await this.recordAudit(userId, 'execution_strategy', execOrder.id, 'confirm_strategy', {
            confirmId: dto.confirmId,
            providerStrategyId: strategyOrderId,
          });
          result = { id: strategyOrderId, txSignature: created.txSignature };
          assistantContent = `TP/SL order placed. ID \`${strategyOrderId}\`.`;
          card = {
            kind: 'strategy_create',
            status: 'open',
            chain: 'sol',
            strategyOrderId,
            orderId: strategyOrderId,
            txHash: created.txSignature,
            title: 'TP/SL armed',
            body: `TP $${payload.triggerOco.tpPriceUsd} · SL $${payload.triggerOco.slPriceUsd}`,
          };
          break;
        }
        if (!payload.strategy) throw new ServiceUnavailableException('Invalid strategy payload.');
        result = (await this.gmgn.createStrategy(payload.strategy)) as Record<string, unknown>;
        const strategyOrderId = String(
          result.strategy_order_id ?? result.order_id ?? randomUUID(),
        );
        const execOrder = await this.prisma.executionOrder.create({
          data: {
            userId,
            tradingAccountId: account.id,
            chain: String(payload.strategy.chain ?? 'sol'),
            kind: ExecutionOrderKind.STRATEGY,
            side: String(payload.strategy.sub_order_type ?? 'strategy'),
            baseToken: String(payload.strategy.base_token ?? ''),
            quoteToken: String(payload.strategy.quote_token ?? ''),
            amountIn: String(payload.strategy.amount_in ?? payload.strategy.amount_in_percent ?? ''),
            providerOrderId: strategyOrderId,
            status: ExecutionOrderStatus.OPEN,
            tradeSessionId: session.id,
            submittedAt: new Date(),
          },
        });
        await this.prisma.executionStrategy.create({
          data: {
            executionOrderId: execOrder.id,
            providerStrategyId: strategyOrderId,
            orderType: String(payload.strategy.order_type ?? 'limit_order'),
            subOrderType: String(payload.strategy.sub_order_type ?? ''),
            params: payload.strategy as Prisma.InputJsonValue,
            status: 'open',
          },
        });
        await this.recordAudit(userId, 'execution_strategy', execOrder.id, 'confirm_strategy', {
          confirmId: dto.confirmId,
          providerStrategyId: strategyOrderId,
        });
        assistantContent = `Strategy order placed. ID \`${strategyOrderId}\`.`;
        card = { strategyOrderId, raw: result };
        break;
      }
      case 'strategy_cancel': {
        if (!payload.cancel) throw new ServiceUnavailableException('Invalid cancel payload.');
        if (useLifi) {
          const cancelChain = payload.cancel.chain.toLowerCase();
          if (isTradeLaunchEvmChain(cancelChain)) {
            const cancelled = await this.cancelLocalStrategy(
              account.id,
              payload.cancel.orderId,
            );
            if (!cancelled) {
              throw new NotFoundException('Local strategy order not found or already closed.');
            }
            result = { id: cancelled.providerOrderId ?? cancelled.id };
            await this.recordAudit(
              userId,
              'execution_strategy',
              payload.cancel.orderId,
              'cancel_strategy',
              {
                confirmId: dto.confirmId,
                chain: cancelChain,
                kind: 'local_strategy',
              },
            );
            assistantContent = `Order \`${payload.cancel.orderId}\` cancelled.`;
            card = {
              orderId: payload.cancel.orderId,
              status: 'cancelled',
              chain: 'robinhood',
            };
            break;
          }
          const orgId =
            payload.organizationId ||
            (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            '';
          const cancelled = await this.jupiterTrigger.cancelOrder({
            organizationId: orgId,
            walletPubkey: payload.cancel.from,
            orderId: payload.cancel.orderId,
          });
          result = { id: cancelled.id, txSignature: cancelled.txSignature };
          await this.recordAudit(
            userId,
            'execution_strategy',
            payload.cancel.orderId,
            'cancel_strategy',
            {
              confirmId: dto.confirmId,
              chain: payload.cancel.chain,
              txSignature: cancelled.txSignature,
            },
          );
          assistantContent = `Order \`${payload.cancel.orderId}\` cancelled.`;
          card = {
            orderId: payload.cancel.orderId,
            txHash: cancelled.txSignature,
            status: 'cancelled',
          };
          break;
        }
        result = (await this.gmgn.cancelStrategy({
          chain: payload.cancel.chain,
          order_id: payload.cancel.orderId,
          from_address: payload.cancel.from,
        })) as Record<string, unknown>;
        await this.recordAudit(userId, 'execution_strategy', payload.cancel.orderId, 'cancel_strategy', {
          confirmId: dto.confirmId,
          chain: payload.cancel.chain,
        });
        assistantContent = `Order \`${payload.cancel.orderId}\` cancelled.`;
        card = { orderId: payload.cancel.orderId, raw: result };
        break;
      }
      case 'copy_trade_arm': {
        if (!payload.copy) throw new ServiceUnavailableException('Invalid copy payload.');
        const task = await this.prisma.copyTradeTask.create({
          data: {
            userId,
            tradingAccountId: account.id,
            chain: payload.copy.chain,
            targetWallet: payload.copy.targetWallet,
            rules: payload.copy.rules as Prisma.InputJsonValue,
            status: CopyTradeTaskStatus.ARMED,
          },
        });
        await this.recordAudit(userId, 'copy_trade_task', task.id, 'arm_copy', {
          confirmId: dto.confirmId,
          targetWallet: payload.copy.targetWallet,
          rules: payload.copy.rules,
        });
        assistantContent = `Copy trade armed for \`${payload.copy.targetWallet.slice(0, 8)}…\`. Task \`${task.id.slice(0, 8)}\`.`;
        card = {
          taskId: task.id,
          status: 'ARMED',
          note: useLifi
            ? 'SIC will mirror Solana buys from the target within your max buy cap.'
            : 'Copy task armed.',
        };
        break;
      }
      case 'withdraw': {
        if (!payload.withdraw) throw new ServiceUnavailableException('Invalid withdraw payload.');
        await assertWithdrawTotp(this.prisma, userId, dto.totpCode);
        const withdrawChain = this.normalizeTradeChainId(payload.withdraw.chain);
        const destination = this.normalizeWithdrawAddress(
          withdrawChain,
          payload.withdraw.destination,
        );
        if (!destination) {
          throw new ServiceUnavailableException('Invalid withdraw destination address.');
        }
        let whitelist = await this.findActiveWithdrawWhitelist(
          account.id,
          withdrawChain,
          destination,
        );
        if (!whitelist) {
          // Confirming a withdraw is an explicit destination approval — upsert allowlist.
          whitelist = await this.prisma.withdrawWhitelistAddress.upsert({
            where: {
              tradingAccountId_chain_address: {
                tradingAccountId: account.id,
                chain: withdrawChain,
                address: destination,
              },
            },
            create: {
              tradingAccountId: account.id,
              chain: withdrawChain,
              address: destination,
              status: WithdrawWhitelistStatus.ACTIVE,
              activatedAt: new Date(),
            },
            update: {
              status: WithdrawWhitelistStatus.ACTIVE,
              activatedAt: new Date(),
            },
          });
          await this.recordAudit(userId, 'withdraw_whitelist', whitelist.id, 'add_whitelist', {
            chain: withdrawChain,
            address: destination,
            via: 'withdraw_confirm',
          });
        }

        if (useLifi) {
          const isSol = withdrawChain === 'sol';
          const isEvm = isTradeLaunchEvmChain(withdrawChain);
          if (!isSol && !isEvm) {
            throw new ServiceUnavailableException(
              'On-chain withdraw supports Solana, Ethereum, BNB Chain, and Robinhood Chain.',
            );
          }
          const walletChain = withdrawChain;
          const wallet = this.walletExact(account, walletChain);
          if (!wallet) {
            throw new NotFoundException(`No ${walletChain} trading wallet.`);
          }
          const orgId =
            payload.organizationId ||
            (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            '';
          const defaultToken = isSol
            ? 'sol'
            : withdrawChain === 'bsc'
              ? 'bnb'
              : 'eth';
          const tokenKey = (payload.withdraw.token || defaultToken).toLowerCase();
          const withdrawal = await this.prisma.withdrawalRequest.create({
            data: {
              userId,
              tradingAccountId: account.id,
              chain: walletChain,
              token: tokenKey,
              amount: payload.withdraw.amount,
              destination: destination,
              status: WithdrawalRequestStatus.SUBMITTED,
              feeBreakdown: { provider: 'turnkey' } as Prisma.InputJsonValue,
            },
          });
          try {
            let hash: string;
            if (isEvm) {
              const resolved = resolveEvmWithdrawToken(walletChain, tokenKey);
              if (!resolved) {
                throw new ServiceUnavailableException(
                  `Withdraw on ${walletChain} supports native gas token, known stables, or a 0x token address.`,
                );
              }
              if (resolved.kind === 'native') {
                const exec = await this.lifiTurnkey.transferEvmNative({
                  organizationId: orgId,
                  chain: walletChain,
                  fromAddress: wallet.address,
                  toAddress: destination,
                  amountEth: payload.withdraw.amount,
                });
                hash = exec.hash;
              } else {
                const exec = await this.lifiTurnkey.transferEvmErc20({
                  organizationId: orgId,
                  chain: walletChain,
                  fromAddress: wallet.address,
                  toAddress: destination,
                  token: resolved.address,
                  amountUi: payload.withdraw.amount,
                  decimals: resolved.decimals,
                });
                hash = exec.hash;
              }
            } else if (tokenKey === 'sol' || tokenKey === 'native') {
              const lamports = Math.round(Number(payload.withdraw.amount) * 1e9);
              if (!Number.isFinite(lamports) || lamports <= 0) {
                throw new ServiceUnavailableException('Invalid SOL withdraw amount.');
              }
              const exec = await this.lifiTurnkey.transferSolanaNative({
                organizationId: orgId,
                fromAddress: wallet.address,
                toAddress: destination,
                lamports,
              });
              hash = exec.hash;
            } else if (tokenKey === 'usdc' || tokenKey === 'usdt') {
              const mint =
                tokenKey === 'usdt'
                  ? 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
                  : 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
              const raw = BigInt(Math.round(Number(payload.withdraw.amount) * 1e6));
              if (raw <= 0n) {
                throw new ServiceUnavailableException('Invalid token withdraw amount.');
              }
              const exec = await this.lifiTurnkey.transferSolanaSpl({
                organizationId: orgId,
                fromAddress: wallet.address,
                toAddress: destination,
                mint,
                rawAmount: raw,
                decimals: 6,
              });
              hash = exec.hash;
            } else {
              throw new ServiceUnavailableException(
                'Withdraw supports SOL, USDC, and USDT on Solana for now.',
              );
            }
            await this.prisma.withdrawalRequest.update({
              where: { id: withdrawal.id },
              data: {
                status: WithdrawalRequestStatus.COMPLETED,
                txHash: hash,
                providerRef: hash,
              },
            });
            result = { hash, withdrawalId: withdrawal.id };
            await this.recordAudit(userId, 'withdrawal_request', withdrawal.id, 'confirm_withdraw', {
              confirmId: dto.confirmId,
              destination: destination,
              amount: payload.withdraw.amount,
              txHash: hash,
            });
            assistantContent = 'Withdrawal submitted on-chain. Details below.';
            card = {
              kind: 'withdraw',
              status: 'completed',
              chain: walletChain,
              withdrawalId: withdrawal.id,
              txHash: hash,
              destination: destination,
              amount: payload.withdraw.amount,
              token: tokenKey,
              title: 'Withdrawal sent',
              body: `Sent ${payload.withdraw.amount} ${tokenKey.toUpperCase()}`,
            };
          } catch (err) {
            const message =
              err instanceof Error ? err.message : typeof err === 'string' ? err : 'Withdraw failed';
            this.logger.error(`Withdraw failed: ${message}`, err instanceof Error ? err.stack : undefined);
            await this.prisma.withdrawalRequest.update({
              where: { id: withdrawal.id },
              data: {
                status: WithdrawalRequestStatus.FAILED,
                feeBreakdown: {
                  provider: 'turnkey',
                  error: message.slice(0, 500),
                } as Prisma.InputJsonValue,
              },
            });
            if (err instanceof ForbiddenException || err instanceof NotFoundException || err instanceof ServiceUnavailableException) {
              throw err;
            }
            throw new ServiceUnavailableException(
              `Withdraw failed: ${message.slice(0, 280)}`,
            );
          }
          break;
        }

        const withdrawal = await this.prisma.withdrawalRequest.create({
          data: {
            userId,
            tradingAccountId: account.id,
            chain: withdrawChain,
            token: payload.withdraw.token,
            amount: payload.withdraw.amount,
            destination,
            status: WithdrawalRequestStatus.SUBMITTED,
            feeBreakdown: { handoff: true } as Prisma.InputJsonValue,
          },
        });
        await this.recordAudit(userId, 'withdrawal_request', withdrawal.id, 'confirm_withdraw', {
          confirmId: dto.confirmId,
          destination,
          amount: payload.withdraw.amount,
        });
        assistantContent = `Withdrawal recorded. Complete any required signing from the account rail if prompted.`;
        card = {
          withdrawalId: withdrawal.id,
          handoffUrl: GMGN_WITHDRAW_HANDOFF_URL,
          destination,
          amount: payload.withdraw.amount,
        };
        break;
      }
      default:
        throw new ServiceUnavailableException('Execution is not available for this action.');
    }
    await this.prisma.tradeConfirmToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    });
    const assistantMessage = await this.prisma.tradeMessage.create({
      data: {
        sessionId: session.id,
        role: MessageRole.ASSISTANT,
        content: assistantContent,
        metadata: {
          cardType: 'execution_result',
          card,
        } as Prisma.InputJsonValue,
      },
    });
    return { result, assistantMessage };
  }
  async cancelStrategyOrder(userId: string, role: string, dto: CancelStrategyOrderDto) {
    await this.assertTradeEnabled(userId, role);
    const account = await this.ensureTradingAccount(userId);
    const chain = dto.chain.toLowerCase();
    if (isTurnkeyLifiLane() && isTradeLaunchEvmChain(chain)) {
      const cancelled = await this.cancelLocalStrategy(account.id, dto.orderId);
      if (!cancelled) throw new NotFoundException('Local strategy order not found or already closed.');
      await this.recordAudit(userId, 'execution_strategy', dto.orderId, 'cancel_strategy', {
        chain,
        source: 'rail',
        kind: 'local_strategy',
      });
      return { result: { id: cancelled.providerOrderId ?? cancelled.id, status: 'cancelled' } };
    }
    const wallet = this.walletForChain(account, dto.chain);
    if (!wallet) throw new NotFoundException('No wallet for chain.');
    if (isTurnkeyLifiLane()) {
      if (!this.jupiterTrigger.isConfigured() || !this.lifiTurnkey.canExecute()) {
        throw new ServiceUnavailableException('TP/SL cancel is not configured.');
      }
      const orgId =
        (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
        process.env.TURNKEY_ORGANIZATION_ID ||
        '';
      const result = await this.jupiterTrigger.cancelOrder({
        organizationId: orgId,
        walletPubkey: wallet.address,
        orderId: dto.orderId,
      });
      await this.recordAudit(userId, 'execution_strategy', dto.orderId, 'cancel_strategy', {
        chain: dto.chain,
        source: 'rail',
        txSignature: result.txSignature,
      });
      return { result };
    }
    if (!this.gmgn.canExecute()) {
      throw new ServiceUnavailableException('Trade execution is not configured.');
    }
    const result = await this.gmgn.cancelStrategy({
      chain: dto.chain,
      order_id: dto.orderId,
      from_address: wallet.address,
    });
    await this.recordAudit(userId, 'execution_strategy', dto.orderId, 'cancel_strategy', {
      chain: dto.chain,
      source: 'rail',
    });
    return { result };
  }

  private async cancelLocalStrategy(tradingAccountId: string, orderId: string) {
    const order = await this.prisma.executionOrder.findFirst({
      where: {
        tradingAccountId,
        chain: { in: [...TRADE_LAUNCH_EVM_CHAINS] },
        kind: ExecutionOrderKind.STRATEGY,
        status: ExecutionOrderStatus.OPEN,
        OR: [{ id: orderId }, { providerOrderId: orderId }],
      },
    });
    if (!order) return null;
    await this.prisma.executionOrder.update({
      where: { id: order.id },
      data: { status: ExecutionOrderStatus.CANCELLED },
    });
    await this.prisma.executionStrategy.updateMany({
      where: {
        executionOrderId: order.id,
        status: { in: ['open', 'triggering'] },
      },
      data: { status: 'cancelled' },
    });
    return order;
  }
  async pauseCopyTask(userId: string, role: string, taskId: string) {
    await this.assertTradeEnabled(userId, role);
    const task = await this.prisma.copyTradeTask.findFirst({
      where: { id: taskId, userId },
    });
    if (!task) throw new NotFoundException('Copy task not found.');
    const updated = await this.prisma.copyTradeTask.update({
      where: { id: taskId },
      data: { status: CopyTradeTaskStatus.PAUSED },
    });
    await this.recordAudit(userId, 'copy_trade_task', taskId, 'pause_copy', {});
    return { task: updated };
  }
  async stopCopyTask(userId: string, role: string, taskId: string) {
    await this.assertTradeEnabled(userId, role);
    const task = await this.prisma.copyTradeTask.findFirst({
      where: { id: taskId, userId },
    });
    if (!task) throw new NotFoundException('Copy task not found.');
    const updated = await this.prisma.copyTradeTask.update({
      where: { id: taskId },
      data: { status: CopyTradeTaskStatus.STOPPED },
    });
    await this.recordAudit(userId, 'copy_trade_task', taskId, 'stop_copy', {});
    return { task: updated };
  }
  async addWithdrawWhitelist(userId: string, role: string, dto: AddWithdrawWhitelistDto) {
    await this.assertTradeEnabled(userId, role);
    const account = await this.ensureTradingAccount(userId);
    const chain = this.normalizeTradeChainId(dto.chain);
    const address = this.normalizeWithdrawAddress(chain, dto.address);
    if (!address) {
      throw new ServiceUnavailableException('Enter a valid withdraw destination address.');
    }
    const row = await this.prisma.withdrawWhitelistAddress.upsert({
      where: {
        tradingAccountId_chain_address: {
          tradingAccountId: account.id,
          chain,
          address,
        },
      },
      create: {
        tradingAccountId: account.id,
        chain,
        address,
        label: dto.label,
        status: WithdrawWhitelistStatus.ACTIVE,
        activatedAt: new Date(),
      },
      update: {
        label: dto.label,
        status: WithdrawWhitelistStatus.ACTIVE,
        activatedAt: new Date(),
      },
    });
    await this.recordAudit(userId, 'withdraw_whitelist', row.id, 'add_whitelist', {
      chain,
      address,
    });
    return { address: row };
  }
  private async buildAssistantReply(input: {
    content: string;
    chain?: string;
    account: Awaited<ReturnType<TradeService['ensureTradingAccount']>>;
    userId: string;
  }) {
    if (input.account.status !== TradingAccountStatus.ACTIVE) {
      const base = this.agent.handleUserMessage({
        content: input.content,
        chain: input.chain,
        gmgnConfigured: this.gmgn.isConfigured(),
        gmgnCanExecute: this.gmgn.canExecute(),
        accountStatus: input.account.status,
        wallets: input.account.wallets,
      });
      return this.stripOrphanConfirm(base);
    }
    const lower = input.content.trim().toLowerCase();
    if (/\b(balance|balances|holdings|portfolio)\b/.test(lower)) {
      const rail = await this.loadAccountRail(input.account);
      const scope = (input.chain || '').toLowerCase();
      const rows = (
        rail.balances as Array<{
          chain: string;
          wallet: string;
          totalUsd?: number;
          holdings: TradeHolding[];
        }>
      ).filter((row) => !scope || row.chain === scope);
      const emptyChains: string[] = [];
      const ordered = [...rows].sort((a, b) => {
        const aN = a.holdings?.length ? 0 : 1;
        const bN = b.holdings?.length ? 0 : 1;
        if (aN !== bN) return aN - bN;
        if (a.chain === 'sol') return -1;
        if (b.chain === 'sol') return 1;
        return a.chain.localeCompare(b.chain);
      });
      let portfolioUsd = 0;
      let hasUsd = false;
      let fundedCount = 0;
      for (const row of ordered) {
        if (!row.holdings?.length) {
          emptyChains.push(row.chain.toUpperCase());
          continue;
        }
        fundedCount += 1;
        const rowUsd =
          row.totalUsd ??
          row.holdings.reduce((sum, h) => sum + (this.holdingUsd(h) ?? 0), 0);
        if (rowUsd > 0) {
          portfolioUsd += rowUsd;
          hasUsd = true;
        }
      }
      if (fundedCount === 0 && emptyChains.length === 0) {
        const walletLines = input.account.wallets
          .filter((w) => isTradeLaunchChain(w.chain))
          .slice(0, 8)
          .map((w) => `- **${w.chain.toUpperCase()}**: \`${w.address}\``)
          .join('\n');
        return {
          content: `No holdings yet. Your linked wallets:\n\n${walletLines}\n\nIf you just deposited, wait a moment and ask again — or check Balances in the account rail.`,
          metadata: {
            cardType: 'balances_card',
            card: {
              kind: 'balances',
              wallets: input.account.wallets.filter((w) => isTradeLaunchChain(w.chain)),
              balances: [],
              totalUsd: 0,
            },
          },
        };
      }
      const usdLabel = hasUsd ? this.formatUsd(portfolioUsd) : null;
      return {
        content:
          fundedCount > 0
            ? `Trading wallet${usdLabel ? ` · **${usdLabel}**` : ''}.`
            : `No token positions yet. Deposit, then ask again.`,
        metadata: {
          cardType: 'balances_card',
          card: {
            kind: 'balances',
            totalUsd: hasUsd ? Number(portfolioUsd.toFixed(4)) : undefined,
            emptyChains,
            balances: ordered,
          },
        },
      };
    }
    const cancelIntent = parseStrategyIntent(input.content, input.chain);
    if (cancelIntent?.action === 'cancel' && cancelIntent.orderId) {
      const wallet = this.walletExact(input.account, cancelIntent.chain);
      const canCancel = isTurnkeyLifiLane()
        ? isTradeLaunchEvmChain(cancelIntent.chain)
          ? this.lifiTurnkey.canExecute()
          : this.jupiterTrigger.isConfigured() && this.lifiTurnkey.canExecute()
        : this.gmgn.canExecute();
      if ((wallet || isTradeLaunchEvmChain(cancelIntent.chain)) && canCancel) {
        const confirmId = randomUUID();
        const orgId = isTurnkeyLifiLane()
          ? (input.account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            undefined
          : undefined;
        return {
          content: `Cancel order \`${cancelIntent.orderId}\` on **${cancelIntent.chain.toUpperCase()}**?`,
          metadata: {
            cardType: 'confirm_card',
            card: {
              confirmId,
              kind: 'strategy_cancel',
              status: 'pending',
              chain: cancelIntent.chain,
              orderId: cancelIntent.orderId,
              executable: true,
              fees: { providerFeeLabel: '—', networkFeeEstimate: '—' },
              note:
                isTurnkeyLifiLane() && isTradeLaunchEvmChain(cancelIntent.chain)
                  ? 'Cancels the local limit / TP/SL watcher (no vault).'
                  : isTurnkeyLifiLane()
                    ? 'Cancels the open limit or TP/SL order.'
                    : undefined,
            },
          },
          confirmToken: {
            confirmId,
            expiresAt: new Date(Date.now() + 120_000),
            payload: {
              kind: 'strategy_cancel',
              organizationId: orgId,
              cancel: {
                chain: cancelIntent.chain,
                orderId: cancelIntent.orderId,
                from: wallet?.address ?? '',
              },
            },
          },
        };
      }
    }
    const strategyIntent = parseStrategyIntent(input.content, input.chain);
    if (strategyIntent?.action === 'create' && strategyIntent.tokenAddress) {
      const cap = getChainCapability(strategyIntent.chain);
      const isSmart = strategyIntent.orderType === 'smart_trade';
      if (isSmart && !cap?.smartTrade) {
        return {
          content: `Smart trade / TP+SL is not supported on ${strategyIntent.chain} yet.`,
          metadata: { cardType: 'error', card: { kind: 'smart_trade_unsupported' } },
        };
      }
      if (!isSmart && !cap?.limitOrder) {
        return {
          content: `Limit/strategy orders are not enabled for ${strategyIntent.chain} yet.`,
          metadata: { cardType: 'error', card: { kind: 'chain_unsupported' } },
        };
      }
      const wallet = this.walletExact(input.account, strategyIntent.chain);

      if (isTurnkeyLifiLane() && isTradeLaunchEvmChain(strategyIntent.chain) && wallet) {
        const evmChain = strategyIntent.chain.toLowerCase();
        const chainLabel =
          getChainCapability(evmChain)?.label ?? evmChain.toUpperCase();
        const nativeLabel = nativeSymbolForEvmChain(evmChain).symbol;
        const orgId =
          (input.account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
          process.env.TURNKEY_ORGANIZATION_ID ||
          undefined;

        const resolveEvmTokenHolding = async (pct: number | null) => {
          const rail = await this.loadAccountRail(input.account);
          const row = (rail.balances as Array<{ chain: string; holdings: TradeHolding[] }>).find(
            (b) => b.chain === evmChain,
          );
          const holding = row?.holdings?.find(
            (h) =>
              (h.address || '').toLowerCase() === strategyIntent.tokenAddress!.toLowerCase(),
          );
          const bal = Number(holding?.balance);
          if (!Number.isFinite(bal) || bal <= 0) return null;
          const decimals =
            holding?.decimals ??
            resolveTokenMeta(strategyIntent.tokenAddress!, evmChain).decimals;
          const ui = pct != null ? (bal * pct) / 100 : bal;
          return String(Math.round(ui * 10 ** decimals));
        };

        const resolveSpendMint = (unitRaw?: string) => {
          const unit = (unitRaw || (evmChain === 'bsc' ? 'bnb' : 'eth')).toLowerCase();
          if (unit === 'usdg' && evmChain === 'robinhood') return ROBINHOOD_USDG;
          if (unit === 'usdc' || unit === 'usdt') {
            const known = knownErc20ForChain(evmChain).find(
              (t) => t.symbol.toLowerCase() === unit,
            );
            if (known) return known.address;
          }
          return LIFI_NATIVE_TOKEN;
        };

        if (!isSmart) {
          const triggerPriceUsd = Number(strategyIntent.checkPrice);
          if (!(triggerPriceUsd > 0)) {
            return {
              content: `Could not parse limit price. Example: \`Limit buy 0x… at $0.05 with 0.01 ${nativeLabel} on ${evmChain}\``,
              metadata: { cardType: 'error', card: { kind: 'strategy_parse' } },
            };
          }
          const isBuy = strategyIntent.subOrderType !== 'buy_high';
          let inputMint: string;
          let outputMint: string;
          let inputAmount = strategyIntent.amountRaw;
          if (isBuy) {
            inputMint = resolveSpendMint(strategyIntent.amountUnit);
            outputMint = strategyIntent.tokenAddress;
            if (!inputAmount) {
              return {
                content: `Include a size to spend, e.g. \`Limit buy 0x… at $0.05 with 0.01 ${nativeLabel} on ${evmChain}\`.`,
                metadata: { cardType: 'error', card: { kind: 'amount_required' } },
              };
            }
          } else {
            inputMint = strategyIntent.tokenAddress;
            outputMint = LIFI_NATIVE_TOKEN;
            if (!inputAmount && strategyIntent.amountPercent != null) {
              inputAmount =
                (await resolveEvmTokenHolding(strategyIntent.amountPercent)) ?? undefined;
            }
            if (!inputAmount) {
              inputAmount = (await resolveEvmTokenHolding(null)) ?? undefined;
            }
            if (!inputAmount) {
              return {
                content: `Hold the token first, or size with %, e.g. \`Limit sell 0x… at $1 sell 50% on ${evmChain}\`.`,
                metadata: { cardType: 'error', card: { kind: 'amount_required' } },
              };
            }
          }

          let spot: number | undefined;
          try {
            const snap = await this.dextools.getTokenSnapshot(
              evmChain,
              strategyIntent.tokenAddress,
            );
            spot = snap.priceUsd;
          } catch {
            spot = undefined;
          }

          const confirmId = randomUUID();
          const localLimit = {
            chain: evmChain,
            walletAddress: wallet.address,
            inputMint,
            outputMint,
            inputAmount,
            triggerMint: strategyIntent.tokenAddress,
            triggerPriceUsd,
            subOrderType: (isBuy ? 'local_limit_buy' : 'local_limit_sell') as
              | 'local_limit_buy'
              | 'local_limit_sell',
            slippageBps: strategyIntent.slippageBps,
          };
          const sideLabel = isBuy ? 'Limit buy' : 'Limit sell';
          return {
            content: `Arm **${sideLabel} at $${triggerPriceUsd}**${spot != null ? ` (spot ~$${spot})` : ''} on ${chainLabel} \`${strategyIntent.tokenAddress.slice(0, 8)}…\`?`,
            metadata: {
              cardType: 'confirm_card',
              card: {
                confirmId,
                kind: 'strategy_create',
                status: 'pending',
                chain: evmChain,
                subOrderType: localLimit.subOrderType,
                tokenAddress: strategyIntent.tokenAddress,
                checkPrice: `$${triggerPriceUsd}`,
                executable: this.lifiTurnkey.canExecute(),
                fees: {
                  providerFeeLabel: 'Network',
                  slippageBps: strategyIntent.slippageBps,
                  networkFeeEstimate: `${nativeLabel} gas`,
                },
                note: 'SIC watches price and swaps when hit. Cancel anytime from the rail.',
              },
            },
            confirmToken: {
              confirmId,
              expiresAt: new Date(Date.now() + 120_000),
              payload: {
                kind: 'strategy_create',
                organizationId: orgId,
                localLimit,
              },
            },
          };
        }

        const tpRatio = Number(
          (
            strategyIntent.conditionOrders?.find(
              (c) => String(c.sub_order_type ?? '') === 'take_profit',
            ) as { price_ratio?: string } | undefined
          )?.price_ratio ?? 0,
        );
        const slRatioRaw = Number(
          (
            strategyIntent.conditionOrders?.find(
              (c) => String(c.sub_order_type ?? '') === 'stop_loss',
            ) as { price_ratio?: string } | undefined
          )?.price_ratio ?? 0,
        );
        if (!(tpRatio > 0) || !(slRatioRaw < 0)) {
          return {
            content: `Could not parse TP/SL. Example: \`Set TP 2x SL -30% on 0x… on ${evmChain}\``,
            metadata: { cardType: 'error', card: { kind: 'strategy_parse' } },
          };
        }

        let spot: number | undefined;
        try {
          const snap = await this.dextools.getTokenSnapshot(
            evmChain,
            strategyIntent.tokenAddress,
          );
          spot = snap.priceUsd;
        } catch {
          spot = undefined;
        }
        if (spot == null || !(spot > 0)) {
          return {
            content: 'Could not resolve a USD price for that token right now. Try again shortly.',
            metadata: { cardType: 'error', card: { kind: 'price_unavailable' } },
          };
        }

        const tpPriceUsd = Number((spot * tpRatio).toPrecision(8));
        const slPriceUsd = Number((spot * (1 + slRatioRaw)).toPrecision(8));
        if (!(tpPriceUsd > slPriceUsd)) {
          return {
            content: `Invalid TP/SL vs spot ($${spot}): TP must be above SL.`,
            metadata: { cardType: 'error', card: { kind: 'invalid_tpsl' } },
          };
        }

        let inputAmount = strategyIntent.amountRaw;
        if (!inputAmount && strategyIntent.amountPercent != null) {
          inputAmount = (await resolveEvmTokenHolding(strategyIntent.amountPercent)) ?? undefined;
          if (!inputAmount) {
            return {
              content: 'No holding found for that token to size a % sell. Deposit or specify an amount.',
              metadata: { cardType: 'error', card: { kind: 'no_holding' } },
            };
          }
        }
        if (!inputAmount) {
          inputAmount = (await resolveEvmTokenHolding(null)) ?? undefined;
          if (!inputAmount) {
            return {
              content: `Include a size, e.g. \`Set TP 2x SL -30% on 0x… on ${evmChain} sell 50%\` or hold the token first.`,
              metadata: { cardType: 'error', card: { kind: 'amount_required' } },
            };
          }
        }

        const confirmId = randomUUID();
        const localOco = {
          chain: evmChain,
          walletAddress: wallet.address,
          inputMint: strategyIntent.tokenAddress,
          outputMint: LIFI_NATIVE_TOKEN,
          inputAmount,
          tpPriceUsd,
          slPriceUsd,
          slippageBps: strategyIntent.slippageBps,
        };
        return {
          content: `Arm **TP $${tpPriceUsd} / SL $${slPriceUsd}** (spot ~$${spot}) on ${chainLabel} \`${strategyIntent.tokenAddress.slice(0, 8)}…\`? SIC watches price and market-sells to ${nativeLabel} when hit.`,
          metadata: {
            cardType: 'confirm_card',
            card: {
              confirmId,
              kind: 'strategy_create',
              status: 'pending',
              chain: evmChain,
              subOrderType: 'local_oco',
              tokenAddress: strategyIntent.tokenAddress,
              checkPrice: `TP $${tpPriceUsd} / SL $${slPriceUsd}`,
              executable: this.lifiTurnkey.canExecute(),
              fees: {
                providerFeeLabel: 'Network',
                slippageBps: strategyIntent.slippageBps,
                networkFeeEstimate: `${nativeLabel} gas`,
              },
              note: 'Tokens stay in your wallet until TP or SL hits. Cancel anytime from the rail.',
            },
          },
          confirmToken: {
            confirmId,
            expiresAt: new Date(Date.now() + 120_000),
            payload: {
              kind: 'strategy_create',
              organizationId: orgId,
              localOco,
            },
          },
        };
      }

      if (isTurnkeyLifiLane() && strategyIntent.chain === 'sol' && wallet) {
        if (!this.jupiterTrigger.isConfigured()) {
          return {
            content: 'Limit / TP/SL orders are not configured on this server yet.',
            metadata: { cardType: 'error', card: { kind: 'trigger_unconfigured' } },
          };
        }

        const resolveSolTokenHolding = async (pct: number | null) => {
          const rail = await this.loadAccountRail(input.account);
          const solRow = (rail.balances as Array<{ chain: string; holdings: TradeHolding[] }>).find(
            (b) => b.chain === 'sol',
          );
          const holding = solRow?.holdings?.find(
            (h) =>
              (h.address || '').toLowerCase() === strategyIntent.tokenAddress!.toLowerCase() ||
              (strategyIntent.tokenAddress === SOL_MINT &&
                (h.symbol || '').toUpperCase() === 'SOL'),
          );
          const bal = Number(holding?.balance);
          if (!Number.isFinite(bal) || bal <= 0) return null;
          const decimals = holding?.decimals ?? 6;
          const ui = pct != null ? (bal * pct) / 100 : bal;
          return String(Math.round(ui * 10 ** decimals));
        };

        const orgId =
          (input.account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
          process.env.TURNKEY_ORGANIZATION_ID ||
          undefined;

        if (!isSmart) {
          const triggerPriceUsd = Number(strategyIntent.checkPrice);
          if (!(triggerPriceUsd > 0)) {
            return {
              content:
                'Could not parse limit price. Example: `Limit buy <MINT> at $0.05 with 0.1 SOL`',
              metadata: { cardType: 'error', card: { kind: 'strategy_parse' } },
            };
          }
          const isBuy = strategyIntent.subOrderType !== 'buy_high';
          let inputMint: string;
          let outputMint: string;
          let inputAmount = strategyIntent.amountRaw;
          if (isBuy) {
            const unit = (strategyIntent.amountUnit || 'sol').toLowerCase();
            inputMint = unit === 'usdc' || unit === 'usdt' ? JUPITER_USDC_MINT : JUPITER_SOL_MINT;
            outputMint = strategyIntent.tokenAddress;
            if (!inputAmount) {
              return {
                content:
                  'Include a size to spend, e.g. `Limit buy <MINT> at $0.05 with 0.1 SOL`.',
                metadata: { cardType: 'error', card: { kind: 'amount_required' } },
              };
            }
          } else {
            inputMint = strategyIntent.tokenAddress;
            outputMint = JUPITER_USDC_MINT;
            if (!inputAmount && strategyIntent.amountPercent != null) {
              inputAmount =
                (await resolveSolTokenHolding(strategyIntent.amountPercent)) ?? undefined;
            }
            if (!inputAmount) {
              inputAmount = (await resolveSolTokenHolding(null)) ?? undefined;
            }
            if (!inputAmount) {
              return {
                content:
                  'Hold the token first, or size with %, e.g. `Limit sell <MINT> at $1 sell 50%`.',
                metadata: { cardType: 'error', card: { kind: 'amount_required' } },
              };
            }
          }

          let spot: number | undefined;
          try {
            const snap = await this.dextools.getTokenSnapshot(
              'solana',
              strategyIntent.tokenAddress,
            );
            spot = snap.priceUsd;
          } catch {
            spot = undefined;
          }

          const confirmId = randomUUID();
          const triggerSingle = {
            walletPubkey: wallet.address,
            inputMint,
            outputMint,
            inputAmount,
            triggerMint: strategyIntent.tokenAddress,
            triggerCondition: (isBuy ? 'below' : 'above') as 'above' | 'below',
            triggerPriceUsd,
            slippageBps: strategyIntent.slippageBps,
            subOrderType: strategyIntent.subOrderType,
          };
          const sideLabel = isBuy ? 'Limit buy' : 'Limit sell';
          return {
            content: `Arm **${sideLabel} at $${triggerPriceUsd}**${spot != null ? ` (spot ~$${spot})` : ''} on \`${strategyIntent.tokenAddress.slice(0, 6)}…\`? Funds stay reserved until fill or cancel.`,
            metadata: {
              cardType: 'confirm_card',
              card: {
                confirmId,
                kind: 'strategy_create',
                status: 'pending',
                chain: 'sol',
                subOrderType: strategyIntent.subOrderType,
                tokenAddress: strategyIntent.tokenAddress,
                checkPrice: `$${triggerPriceUsd}`,
                executable: this.lifiTurnkey.canExecute(),
                fees: {
                  providerFeeLabel: 'Network',
                  slippageBps: strategyIntent.slippageBps,
                  networkFeeEstimate: '~0.002 SOL',
                },
                note: 'Irreversible once confirmed. Cancel returns remaining funds.',
              },
            },
            confirmToken: {
              confirmId,
              expiresAt: new Date(Date.now() + 120_000),
              payload: {
                kind: 'strategy_create',
                organizationId: orgId,
                triggerSingle,
              },
            },
          };
        }

        const tpRatio = Number(
          (
            strategyIntent.conditionOrders?.find(
              (c) => String(c.sub_order_type ?? '') === 'take_profit',
            ) as { price_ratio?: string } | undefined
          )?.price_ratio ?? 0,
        );
        const slRatioRaw = Number(
          (
            strategyIntent.conditionOrders?.find(
              (c) => String(c.sub_order_type ?? '') === 'stop_loss',
            ) as { price_ratio?: string } | undefined
          )?.price_ratio ?? 0,
        );
        if (!(tpRatio > 0) || !(slRatioRaw < 0)) {
          return {
            content:
              'Could not parse TP/SL. Example: `Set TP 2x SL -30% on <TOKEN_MINT>` or include sell size.',
            metadata: { cardType: 'error', card: { kind: 'strategy_parse' } },
          };
        }

        let spot: number | undefined;
        try {
          const snap = await this.dextools.getTokenSnapshot('solana', strategyIntent.tokenAddress);
          spot = snap.priceUsd;
        } catch {
          spot = undefined;
        }
        if (spot == null || !(spot > 0)) {
          return {
            content: 'Could not resolve a USD price for that token right now. Try again shortly.',
            metadata: { cardType: 'error', card: { kind: 'price_unavailable' } },
          };
        }

        const tpPriceUsd = Number((spot * tpRatio).toPrecision(8));
        const slPriceUsd = Number((spot * (1 + slRatioRaw)).toPrecision(8));
        if (!(tpPriceUsd > slPriceUsd)) {
          return {
            content: `Invalid TP/SL vs spot ($${spot}): TP must be above SL.`,
            metadata: { cardType: 'error', card: { kind: 'invalid_tpsl' } },
          };
        }

        let inputAmount = strategyIntent.amountRaw;
        if (!inputAmount && strategyIntent.amountPercent != null) {
          inputAmount = (await resolveSolTokenHolding(strategyIntent.amountPercent)) ?? undefined;
          if (!inputAmount) {
            return {
              content: 'No holding found for that mint to size a % sell. Deposit or specify an amount.',
              metadata: { cardType: 'error', card: { kind: 'no_holding' } },
            };
          }
        }
        if (!inputAmount) {
          inputAmount = (await resolveSolTokenHolding(null)) ?? undefined;
          if (!inputAmount) {
            return {
              content:
                'Include a size, e.g. `Set TP 2x SL -30% on <MINT> sell 50%` or hold the token first.',
              metadata: { cardType: 'error', card: { kind: 'amount_required' } },
            };
          }
        }

        const confirmId = randomUUID();
        const triggerOco = {
          walletPubkey: wallet.address,
          inputMint: strategyIntent.tokenAddress,
          outputMint: JUPITER_USDC_MINT,
          inputAmount,
          triggerMint: strategyIntent.tokenAddress,
          tpPriceUsd,
          slPriceUsd,
          slippageBps: strategyIntent.slippageBps,
        };
        return {
          content: `Arm **TP $${tpPriceUsd} / SL $${slPriceUsd}** (spot ~$${spot}) on \`${strategyIntent.tokenAddress.slice(0, 6)}…\`? Funds stay reserved until fill or cancel.`,
          metadata: {
            cardType: 'confirm_card',
            card: {
              confirmId,
              kind: 'strategy_create',
              status: 'pending',
              chain: 'sol',
              subOrderType: 'oco',
              tokenAddress: strategyIntent.tokenAddress,
              checkPrice: `TP $${tpPriceUsd} / SL $${slPriceUsd}`,
              executable: this.lifiTurnkey.canExecute(),
              fees: {
                providerFeeLabel: 'Network',
                slippageBps: strategyIntent.slippageBps,
                networkFeeEstimate: '~0.002 SOL',
              },
              note: 'Irreversible once confirmed. Cancel returns remaining funds.',
            },
          },
          confirmToken: {
            confirmId,
            expiresAt: new Date(Date.now() + 120_000),
            payload: {
              kind: 'strategy_create',
              organizationId: orgId,
              triggerOco,
            },
          },
        };
      }

      const body = wallet ? buildStrategyBody(strategyIntent, wallet.address) : null;
      if (body && this.gmgn.canExecute()) {
        const confirmId = randomUUID();
        return {
          content: `Review your **${strategyIntent.subOrderType.replace(/_/g, ' ')}** strategy on **${strategyIntent.chain.toUpperCase()}** and confirm.`,
          metadata: {
            cardType: 'confirm_card',
            card: {
              confirmId,
              kind: 'strategy_create',
              status: 'pending',
              chain: strategyIntent.chain,
              subOrderType: strategyIntent.subOrderType,
              checkPrice: strategyIntent.checkPrice,
              tokenAddress: strategyIntent.tokenAddress,
              executable: true,
              fees: {
                providerFeeLabel: 'Network',
                networkFeeEstimate: strategyIntent.chain === 'sol' ? '~0.002 SOL priority' : '—',
              },
            },
          },
          confirmToken: {
            confirmId,
            expiresAt: new Date(Date.now() + 120_000),
            payload: { kind: 'strategy_create', strategy: body },
          },
        };
      }
    }
    const copyIntent = parseCopyIntent(input.content, input.chain);
    if (copyIntent) {
      const cap = getChainCapability(copyIntent.chain);
      if (!cap?.copyTrade) {
        return {
          content: `Copy trade is not enabled for ${copyIntent.chain} in SIC yet.`,
          metadata: { cardType: 'error', card: { kind: 'copy_unsupported' } },
        };
      }
      const confirmId = randomUUID();
      const useTurnkey = isTurnkeyLifiLane();
      return {
        content: `Arm copy trade for \`${copyIntent.targetWallet.slice(0, 8)}…\` on **${copyIntent.chain.toUpperCase()}**?`,
        metadata: {
          cardType: 'confirm_card',
          card: {
            confirmId,
            kind: 'copy_trade_arm',
            status: 'pending',
            chain: copyIntent.chain,
            targetWallet: copyIntent.targetWallet,
            maxBuyNative: copyIntent.maxBuyNative ?? copyIntent.rules.maxBuyNative,
            executable: useTurnkey ? this.lifiTurnkey.canExecute() : this.gmgn.canExecute(),
            fees: {
              providerFeeLabel: 'Network',
              networkFeeEstimate: 'Per fill',
            },
            note: 'Caps and filters apply. You can pause or stop from the account rail.',
          },
        },
        confirmToken: {
          confirmId,
          expiresAt: new Date(Date.now() + 120_000),
          payload: {
            kind: 'copy_trade_arm',
            copy: {
              chain: copyIntent.chain,
              targetWallet: copyIntent.targetWallet,
              rules: copyIntent.rules,
            },
          },
        },
      };
    }
    const withdrawIntent = parseWithdrawIntent(input.content, input.chain);
    if (withdrawIntent?.amount && withdrawIntent.destination) {
      const confirmId = randomUUID();
      const token =
        withdrawIntent.token ??
        (withdrawIntent.chain === 'bsc'
          ? 'bnb'
          : isTradeLaunchEvmChain(withdrawIntent.chain)
            ? 'eth'
            : 'sol');
      const useTurnkey = isTurnkeyLifiLane();
      const withdrawChain = this.normalizeTradeChainId(withdrawIntent.chain);
      const withdrawDestination = this.normalizeWithdrawAddress(
        withdrawChain,
        withdrawIntent.destination,
      );
      const withdrawChainOk =
        withdrawChain === 'sol' || isTradeLaunchEvmChain(withdrawChain);
      const executable = useTurnkey
        ? this.lifiTurnkey.canExecute() && withdrawChainOk
        : this.gmgn.canExecute();
      const orgId = useTurnkey
        ? (input.account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
          process.env.TURNKEY_ORGANIZATION_ID ||
          undefined
        : undefined;
      const allowlisted = await this.findActiveWithdrawWhitelist(
        input.account.id,
        withdrawChain,
        withdrawDestination,
      );
      const allowlistNote = allowlisted
        ? 'Irreversible once submitted.'
        : 'This address is not allowlisted yet — confirming adds it to your allowlist and sends the withdrawal.';
      const totp = await this.prisma.user.findUnique({
        where: { id: input.userId },
        select: { totpEnabled: true },
      });
      const totpRequired = Boolean(totp?.totpEnabled);
      return {
        content: allowlisted
          ? `Withdraw **${withdrawIntent.amount} ${token.toUpperCase()}** to \`${withdrawDestination.slice(0, 8)}…\`?`
          : `Withdraw **${withdrawIntent.amount} ${token.toUpperCase()}** to \`${withdrawDestination.slice(0, 8)}…\`?\n\nThat destination is not on your allowlist yet. Confirm to add it and send.`,
        metadata: {
          cardType: 'confirm_card',
          card: {
            confirmId,
            kind: 'withdraw',
            status: 'pending',
            chain: withdrawChain,
            amount: withdrawIntent.amount,
            token,
            destination: withdrawDestination,
            executable,
            fees: { providerFeeLabel: 'Network fee applies', networkFeeEstimate: '—' },
            note: totpRequired
              ? `${allowlistNote} Enter the code from your authenticator to send.`
              : allowlistNote,
            allowlistPending: !allowlisted,
            totpRequired,
          },
        },
        confirmToken: {
          confirmId,
          expiresAt: new Date(Date.now() + 120_000),
          payload: {
            kind: 'withdraw',
            organizationId: orgId,
            withdraw: {
              chain: withdrawChain,
              token,
              amount: withdrawIntent.amount,
              destination: withdrawDestination,
              handoff: !useTurnkey,
              ensureAllowlisted: !allowlisted,
            },
          },
        },
      };
    }
    const intent = parseSwapIntent(input.content, input.chain);
    const wallet = this.walletForChain(
      input.account,
      intent?.chain ?? input.chain ?? 'sol',
    );
    const canQuote = isTurnkeyLifiLane()
      ? this.lifiTurnkey.isConfigured()
      : this.gmgn.isConfigured();

    if (!intent) {
      const lower = input.content.trim().toLowerCase();
      const tradeLike =
        /\b(buy|sell|swap|market|liquidate|flatten|dump|exit)\b/.test(lower) ||
        /\bselll+\b/.test(lower) ||
        /\bbuyy+\b/.test(lower) ||
        /\d+(\.\d+)?\s*(sol|eth|bnb|usdc|%)/.test(lower);
      if (tradeLike) {
        return guideUnsupportedTradeCommand(input.content, input.chain ?? wallet?.chain);
      }
    }

    if (intent && wallet && canQuote) {
      if (!isChainEnabled(intent.chain)) {
        return {
          content: `Market swap is not enabled for ${intent.chain} yet.`,
          metadata: { cardType: 'error', card: { kind: 'chain_unsupported' } },
        };
      }
      let pair = buildSwapPair(intent, wallet.address);
      if (!pair) {
        return guideUnsupportedTradeCommand(input.content, intent.chain);
      }
      // Percent sells: resolve bag size → absolute amount, then quote like a normal swap.
      if (pair.percent != null) {
        const rail = await this.loadAccountRail(input.account);
        const row = (
          rail.balances as Array<{ chain: string; holdings: TradeHolding[] }>
        ).find((b) => b.chain === intent.chain);
        const tokenKey = (pair.inputToken || '').toLowerCase();
        const holding = row?.holdings?.find(
          (h) =>
            (h.address || '').toLowerCase() === tokenKey ||
            (intent.tokenSymbol &&
              (h.symbol || '').toUpperCase() === intent.tokenSymbol.toUpperCase()),
        );
        const bal = Number(holding?.balance);
        if (!Number.isFinite(bal) || bal <= 0) {
          return {
            content: [
              `I couldn’t find a **${intent.tokenSymbol || 'token'}** balance on **${intent.chain.toUpperCase()}** to sell ${pair.percent}% of.`,
              ``,
              `Try \`Show my balances\`, then e.g. \`Sell ${pair.percent}% of <TOKEN_MINT>\`.`,
            ].join('\n'),
            metadata: {
              cardType: 'account_notice',
              card: { kind: 'command_guide', topic: 'percent_no_holding' },
            },
          };
        }
        const decimals = holding?.decimals ?? resolveTokenMeta(pair.inputToken, intent.chain).decimals ?? 6;
        const ui = (bal * pair.percent) / 100;
        const raw = String(Math.round(ui * 10 ** decimals));
        if (!raw || raw === '0') {
          return {
            content: `That % of your bag is too small to sell. Try a larger % or \`Show my balances\`.`,
            metadata: {
              cardType: 'account_notice',
              card: { kind: 'command_guide', topic: 'percent_too_small' },
            },
          };
        }
        pair = {
          fromAddress: pair.fromAddress,
          inputToken: pair.inputToken,
          outputToken: pair.outputToken,
          inputAmount: raw,
        };
      }
      if (pair && pair.inputAmount) {
        try {
          const quote = isTurnkeyLifiLane()
            ? await this.lifiTurnkey.quote({
                chain: intent.chain,
                fromAddress: pair.fromAddress,
                inputToken: pair.inputToken,
                outputToken: pair.outputToken,
                inputAmount: pair.inputAmount,
                slippageBps: intent.slippageBps,
              })
            : await this.gmgn.quote({
                chain: intent.chain,
                fromAddress: pair.fromAddress,
                inputToken: pair.inputToken,
                outputToken: pair.outputToken,
                inputAmount: pair.inputAmount,
                slippageBps: intent.slippageBps,
              });
          const confirmId = randomUUID();
          const swapPayload = {
            chain: intent.chain,
            from: pair.fromAddress,
            input_token: pair.inputToken,
            output_token: pair.outputToken,
            amount: pair.inputAmount,
            slippage: intent.slippageBps,
            anti_mev: intent.chain !== 'base',
          };
          const executable = isTurnkeyLifiLane()
            ? this.lifiTurnkey.canExecute()
            : this.gmgn.canExecute();
          const orgId =
            (input.account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
            process.env.TURNKEY_ORGANIZATION_ID ||
            undefined;
          const outDisplay =
            formatRawTokenAmount(
              quote.estimatedOutput,
              quote.outputToken || pair.outputToken,
              intent.chain,
            ) ?? quote.estimatedOutput;
          const minDisplay = quote.minOutput
            ? formatRawTokenAmount(
                quote.minOutput,
                quote.outputToken || pair.outputToken,
                intent.chain,
              ) ?? quote.minOutput
            : null;
          const inDisplay =
            formatRawTokenAmount(
              pair.inputAmount,
              pair.inputToken,
              intent.chain,
            ) ?? pair.inputAmount;
          const confirmExpiresAt = new Date(Date.now() + 90_000);
          return {
            content: `Quote ready on **${intent.chain.toUpperCase()}**. Estimated out: **${outDisplay}**${
              minDisplay ? ` (min ${minDisplay})` : ''
            }. Review fees and confirm within **90 seconds**.`,
            metadata: {
              cardType: 'quote_card',
              card: {
                confirmId,
                kind: 'market_swap',
                status: 'quoted',
                chain: intent.chain,
                fromAddress: pair.fromAddress,
                inputToken: pair.inputToken,
                outputToken: pair.outputToken,
                inputAmount: pair.inputAmount,
                inputAmountDisplay: inDisplay,
                estimatedOutput: outDisplay,
                estimatedOutputRaw: quote.estimatedOutput,
                minOutput: minDisplay,
                minOutputRaw: quote.minOutput,
                slippage: quote.slippage,
                provider: isTurnkeyLifiLane() ? 'turnkey_lifi' : 'gmgn',
                gmgnConfigured: this.gmgn.isConfigured(),
                gmgnCanExecute: this.gmgn.canExecute(),
                expiresAt: confirmExpiresAt.toISOString(),
                fees: {
                  providerFeeLabel: 'Routing',
                  slippageBps: intent.slippageBps,
                  networkFeeEstimate: intent.chain === 'sol' ? '~0.002 SOL priority' : '—',
                },
                executable,
              },
            },
            confirmToken: {
              confirmId,
              expiresAt: confirmExpiresAt,
              payload: {
                kind: 'market_swap',
                swap: swapPayload,
                quote,
                lifiQuote: isTurnkeyLifiLane()
                  ? {
                      routeProvider: quote.routeProvider,
                      transactionRequest: quote.transactionRequest,
                      transaction: quote.transaction,
                      requestId: quote.requestId,
                      raw: quote.raw,
                    }
                  : undefined,
                organizationId: orgId,
              },
            },
          };
        } catch (err) {
          return {
            content: `Could not fetch a quote: ${err instanceof Error ? err.message : 'Unknown error'}`,
            metadata: {
              cardType: 'error',
              card: { kind: 'quote_failed' },
            },
          };
        }
      }
    }
    const base = this.agent.handleUserMessage({
      content: input.content,
      chain: input.chain,
      gmgnConfigured: this.gmgn.isConfigured(),
      gmgnCanExecute: this.gmgn.canExecute(),
      accountStatus: input.account.status,
      wallets: input.account.wallets,
    });
    return this.stripOrphanConfirm(base);
  }

  async listSwapTokens(userId: string, role: string, chain: string) {
    await this.assertTradeEnabled(userId, role);
    const id = this.normalizeTradeChainId(chain);
    if (!isTradeLaunchChain(id)) {
      throw new BadRequestException('That chain is not available for swaps.');
    }
    const listed = await this.lifiTurnkey.listTokens(id).catch(
      (): Array<{ address: string; symbol: string; name: string; decimals: number; logoURI?: string }> => [],
    );
    const fallback = this.fallbackSwapTokens(id);
    const native = fallback[0];
    const seen = new Set<string>();
    const tokens: Array<{
      address: string;
      symbol: string;
      name: string;
      decimals: number;
      logoURI?: string;
    }> = [];

    const push = (token: {
      address: string;
      symbol: string;
      name: string;
      decimals: number;
      logoURI?: string;
    }) => {
      const addressKey = token.address.trim().toLowerCase();
      const nativeHit = this.isNativeSwapTokenRef(id, token.address, token.symbol);
      const dedupeKey = nativeHit ? `native:${id}` : addressKey || token.symbol.toLowerCase();
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      if (nativeHit && native) {
        tokens.push({
          ...native,
          logoURI: token.logoURI,
        });
        return;
      }
      tokens.push(token);
    };

    if (native) push(native);
    for (const token of fallback.slice(1)) push(token);
    for (const token of listed) push(token);

    return { chain: id, tokens: tokens.slice(0, 60) };
  }

  async lookupSwapToken(userId: string, role: string, chain: string, token: string) {
    await this.assertTradeEnabled(userId, role);
    const id = this.normalizeTradeChainId(chain);
    if (!isTradeLaunchChain(id)) {
      throw new BadRequestException('That chain is not available for swaps.');
    }
    if (!token.trim()) throw new BadRequestException('Paste a token address.');
    const resolved = await this.resolveSwapToken(id, token);
    return { chain: id, token: resolved };
  }

  async quoteDeskSwap(userId: string, role: string, dto: SwapQuoteDto) {
    await this.assertTradeEnabled(userId, role);
    if (!isTurnkeyLifiLane() || !this.lifiTurnkey.canExecute()) {
      throw new ServiceUnavailableException('Swap execution is not configured on this server.');
    }
    const fromChain = this.normalizeTradeChainId(dto.fromChain);
    const toChain = this.normalizeTradeChainId(dto.toChain);
    if (!isTradeLaunchChain(fromChain) || !isTradeLaunchChain(toChain)) {
      throw new BadRequestException('That chain is not available for swaps.');
    }
    const account = await this.ensureTradingAccount(userId);
    if (account.status !== TradingAccountStatus.ACTIVE) {
      throw new BadRequestException('Enable Specko Trade before swapping.');
    }
    const fromWallet = this.walletExact(account, fromChain);
    const toWallet = this.walletExact(account, toChain);
    if (!fromWallet || !toWallet) {
      throw new BadRequestException('A custody wallet is missing for that chain.');
    }

    const fromToken = await this.resolveSwapToken(fromChain, dto.fromToken);
    const toToken = await this.resolveSwapToken(toChain, dto.toToken);
    if (
      fromChain === toChain &&
      fromToken.address.toLowerCase() === toToken.address.toLowerCase()
    ) {
      throw new BadRequestException('Pick two different tokens.');
    }
    const inputAmount = humanAmountToRaw(dto.amount, fromToken.decimals);
    const slippageBps = dto.slippageBps ?? 50;
    const quote = await this.lifiTurnkey.quoteCrossChain({
      chain: fromChain,
      toChain,
      fromAddress: fromWallet.address,
      toAddress: toWallet.address,
      inputToken: fromToken.address,
      outputToken: toToken.address,
      inputAmount,
      slippageBps,
    });
    const route = extractLifiRouteSteps(quote.raw, quote.tool);
    const confirmId = randomUUID();
    const expiresAt = new Date(Date.now() + 90_000);
    const orgId =
      (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
      process.env.TURNKEY_ORGANIZATION_ID ||
      '';
    await this.prisma.tradeConfirmToken.create({
      data: {
        userId,
        messageId: `desk:${confirmId}`,
        confirmId,
        expiresAt,
        payload: {
          kind: 'desk_swap',
          fromChain,
          toChain,
          fromAddress: fromWallet.address,
          toAddress: toWallet.address,
          fromToken: fromToken.address,
          toToken: toToken.address,
          fromSymbol: fromToken.symbol,
          toSymbol: toToken.symbol,
          inputAmount,
          estimatedOutput: quote.estimatedOutput,
          minOutput: quote.minOutput ?? null,
          slippageBps,
          organizationId: orgId,
          lifiQuote: {
            routeProvider: 'lifi',
            transactionRequest: quote.transactionRequest ?? null,
            transaction: quote.transaction ?? null,
            raw: quote.raw ?? null,
          },
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      confirmId,
      expiresAt: expiresAt.toISOString(),
      fromChain,
      toChain,
      fromAddress: fromWallet.address,
      toAddress: toWallet.address,
      fromToken: fromToken.address,
      toToken: toToken.address,
      fromSymbol: fromToken.symbol,
      toSymbol: toToken.symbol,
      amountIn: formatRawTokenAmount(inputAmount, fromToken.address, fromChain) ?? dto.amount,
      amountOut:
        formatRawTokenAmount(quote.estimatedOutput, toToken.address, toChain) ??
        quote.estimatedOutput,
      amountOutMin: quote.minOutput
        ? formatRawTokenAmount(quote.minOutput, toToken.address, toChain) ?? quote.minOutput
        : null,
      tool: quote.tool ?? null,
      slippageBps,
      route,
    };
  }

  async executeDeskSwap(userId: string, role: string, dto: SwapExecuteDto) {
    await this.assertTradeEnabled(userId, role);
    if (!this.lifiTurnkey.canExecute()) {
      throw new ServiceUnavailableException('Swap execution is not configured on this server.');
    }
    const tokenRow = await this.prisma.tradeConfirmToken.findFirst({
      where: { confirmId: dto.confirmId, userId },
    });
    if (!tokenRow) throw new NotFoundException('Quote not found. Request a new one.');
    if (tokenRow.usedAt) throw new ForbiddenException('This quote was already used.');
    if (tokenRow.expiresAt <= new Date()) {
      throw new ForbiddenException('Quote expired. Request a new one.');
    }
    const payload = tokenRow.payload as {
      kind?: string;
      fromChain?: string;
      toChain?: string;
      fromAddress?: string;
      fromToken?: string;
      toToken?: string;
      fromSymbol?: string;
      toSymbol?: string;
      inputAmount?: string;
      estimatedOutput?: string;
      organizationId?: string;
      lifiQuote?: Record<string, unknown>;
    };
    if (payload.kind !== 'desk_swap' || !payload.lifiQuote || !payload.fromAddress) {
      throw new BadRequestException('That quote cannot be executed.');
    }
    const account = await this.ensureTradingAccount(userId);
    const orgId =
      payload.organizationId ||
      (account as { turnkeySubOrgId?: string | null }).turnkeySubOrgId ||
      process.env.TURNKEY_ORGANIZATION_ID ||
      '';
    const exec = await this.lifiTurnkey.executeQuotedSwap({
      chain: String(payload.fromChain ?? 'eth'),
      fromAddress: payload.fromAddress,
      organizationId: orgId,
      lifiQuote: payload.lifiQuote,
    });
    await this.prisma.tradeConfirmToken.update({
      where: { id: tokenRow.id },
      data: { usedAt: new Date() },
    });
    const session = await this.ensureSession(userId);
    const fromChain = String(payload.fromChain ?? 'eth');
    const order = await this.prisma.executionOrder.create({
      data: {
        userId,
        tradingAccountId: account.id,
        provider: ExecutionProviderEnum.SELF_CUSTODY,
        chain: fromChain,
        kind: ExecutionOrderKind.MARKET,
        side: 'swap',
        baseToken: String(payload.fromToken ?? ''),
        quoteToken: String(payload.toToken ?? ''),
        amountIn: String(payload.inputAmount ?? ''),
        amountOut: payload.estimatedOutput ? String(payload.estimatedOutput) : undefined,
        providerOrderId: exec.hash,
        status: ExecutionOrderStatus.FILLED,
        txHashes: exec.hash ? [exec.hash] : [],
        tradeSessionId: session.id,
        submittedAt: new Date(),
        filledAt: new Date(),
      },
    });
    emitExecutionFilled(order);
    return {
      hash: exec.hash,
      fromChain,
      toChain: payload.toChain ?? fromChain,
      fromSymbol: payload.fromSymbol ?? 'Token',
      toSymbol: payload.toSymbol ?? 'Token',
      amountIn:
        formatRawTokenAmount(payload.inputAmount, payload.fromToken, fromChain) ??
        payload.inputAmount,
      amountOut: payload.estimatedOutput
        ? formatRawTokenAmount(payload.estimatedOutput, payload.toToken, payload.toChain ?? fromChain)
        : null,
    };
  }

  private fallbackSwapTokens(chain: string): Array<{
    address: string;
    symbol: string;
    name: string;
    decimals: number;
  }> {
    const native =
      chain === 'sol'
        ? { address: LIFI_SOL_NATIVE, symbol: 'SOL', name: 'Solana', decimals: 9 }
        : {
            address: LIFI_NATIVE_TOKEN,
            symbol: nativeSymbolForEvmChain(chain).symbol,
            name: nativeSymbolForEvmChain(chain).name,
            decimals: 18,
          };
    const known = knownErc20ForChain(chain).map((token) => ({
      address: token.address,
      symbol: token.symbol,
      name: token.symbol,
      decimals: token.decimals,
    }));
    if (chain === 'sol') {
      known.unshift(
        {
          address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
        },
        {
          address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
          symbol: 'USDT',
          name: 'USDT',
          decimals: 6,
        },
      );
    }
    return [native, ...known];
  }

  private isNativeSwapTokenRef(chain: string, address?: string | null, symbol?: string | null) {
    const key = (address || '').trim().toLowerCase();
    const sym = (symbol || '').trim().toLowerCase();
    if (!key || key === 'native') return true;
    if (chain === 'sol') {
      return (
        key === LIFI_SOL_NATIVE ||
        key === SOL_MINT.toLowerCase() ||
        sym === 'sol'
      );
    }
    return (
      key === LIFI_NATIVE_TOKEN.toLowerCase() ||
      key === EVM_NATIVE.toLowerCase() ||
      sym === nativeSymbolForEvmChain(chain).symbol.toLowerCase()
    );
  }

  private async resolveSwapToken(chain: string, token: string) {
    const raw = token.trim();
    const key = raw.toLowerCase();
    const fallback = this.fallbackSwapTokens(chain);
    const native = fallback[0];
    if (this.isNativeSwapTokenRef(chain, raw, raw) || (native && key === native.symbol.toLowerCase())) {
      if (!native) throw new BadRequestException('Unknown token.');
      return native;
    }
    const known = fallback.find((row) => row.address.toLowerCase() === key || row.symbol.toLowerCase() === key);
    if (known) return known;
    const listed = await this.lifiTurnkey.listTokens(chain).catch(
      (): Array<{ address: string; symbol: string; name: string; decimals: number; logoURI?: string }> => [],
    );
    const fromList = listed.find((row) => row.address.toLowerCase() === key);
    if (fromList) {
      return {
        address: fromList.address,
        symbol: fromList.symbol,
        name: fromList.name,
        decimals: fromList.decimals,
      };
    }
    const looked = await this.lifiTurnkey.lookupToken(chain, raw);
    if (looked) {
      return {
        address: looked.address,
        symbol: looked.symbol,
        name: looked.name,
        decimals: looked.decimals,
      };
    }
    const scout = await fetchErc20TokenMeta(chain, raw);
    if (scout) return scout;
    throw new BadRequestException('Token not found on that chain.');
  }

  /** Never show a Confirm button without a persisted TradeConfirmToken row. */
  private stripOrphanConfirm(reply: {
    content: string;
    metadata?: Record<string, unknown>;
    confirmToken?: {
      confirmId: string;
      expiresAt: Date;
      payload: ConfirmPayload;
    };
  }) {
    if (reply.confirmToken) return reply;
    const metadata = reply.metadata ? { ...reply.metadata } : undefined;
    const card = metadata?.card;
    if (card && typeof card === 'object' && card !== null && 'confirmId' in card) {
      const nextCard = { ...(card as Record<string, unknown>) };
      delete nextCard.confirmId;
      nextCard.executable = false;
      metadata!.card = nextCard;
    }
    return { content: reply.content, metadata, confirmToken: undefined };
  }

  private async fetchSolNativeBalance(address: string): Promise<string | null> {
    try {
      const rpc =
        process.env.SOLANA_RPC_URL?.trim() ||
        (process.env.HELIUS_API_KEY
          ? `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY.trim()}`
          : 'https://api.mainnet-beta.solana.com');
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBalance',
          params: [address],
        }),
      });
      const json = (await res.json()) as { result?: { value?: number } };
      const lamports = json.result?.value;
      if (typeof lamports !== 'number') return null;
      return (lamports / 1e9).toFixed(6).replace(/\.?0+$/, '') || '0';
    } catch {
      return null;
    }
  }
  private async recordAudit(
    userId: string,
    entityType: string,
    entityId: string,
    action: string,
    payload?: Record<string, unknown>,
  ) {
    await this.prisma.executionAuditEvent.create({
      data: {
        userId,
        entityType,
        entityId,
        action,
        payload: payload ? (payload as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
  }
}

function extractLifiRouteSteps(
  raw: unknown,
  fallbackTool?: string | null,
): Array<{
  tool: string;
  type: string;
  fromSymbol?: string;
  toSymbol?: string;
  fromAmount?: string;
  toAmount?: string;
}> {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const steps = body && Array.isArray(body.includedSteps) ? body.includedSteps : null;
  if (steps?.length) {
    return steps.map((step) => {
      const row = step && typeof step === 'object' ? (step as Record<string, unknown>) : {};
      const action =
        row.action && typeof row.action === 'object'
          ? (row.action as Record<string, unknown>)
          : {};
      const estimate =
        row.estimate && typeof row.estimate === 'object'
          ? (row.estimate as Record<string, unknown>)
          : {};
      const fromToken =
        action.fromToken && typeof action.fromToken === 'object'
          ? (action.fromToken as Record<string, unknown>)
          : {};
      const toToken =
        action.toToken && typeof action.toToken === 'object'
          ? (action.toToken as Record<string, unknown>)
          : {};
      const toolDetails =
        row.toolDetails && typeof row.toolDetails === 'object'
          ? (row.toolDetails as Record<string, unknown>)
          : {};
      return {
        tool: String(toolDetails.name ?? row.tool ?? 'route'),
        type: String(row.type ?? 'swap'),
        fromSymbol:
          typeof fromToken.symbol === 'string' ? fromToken.symbol : undefined,
        toSymbol: typeof toToken.symbol === 'string' ? toToken.symbol : undefined,
        fromAmount:
          estimate.fromAmount != null
            ? String(estimate.fromAmount)
            : action.fromAmount != null
              ? String(action.fromAmount)
              : undefined,
        toAmount: estimate.toAmount != null ? String(estimate.toAmount) : undefined,
      };
    });
  }
  if (fallbackTool) {
    return [{ tool: fallbackTool, type: 'swap' }];
  }
  return [];
}

function humanAmountToRaw(amount: string, decimals: number): string {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new BadRequestException('Enter a valid amount.');
  }
  const [whole, frac = ''] = trimmed.split('.');
  if (frac.length > decimals) {
    throw new BadRequestException('Too many decimal places for this token.');
  }
  const padded = `${frac}${'0'.repeat(decimals)}`.slice(0, decimals);
  const raw = `${whole}${padded}`.replace(/^0+(?=\d)/, '');
  if (!raw || raw === '0') {
    throw new BadRequestException('Amount is too small.');
  }
  return raw;
}
