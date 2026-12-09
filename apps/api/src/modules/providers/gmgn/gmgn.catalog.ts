import { scrubVendorNames } from '../../../common/provider-privacy';
import { toGmgnChain } from './gmgn-chains';

/**
 * Declarative GMGN market-data catalog (OpenAPI https://openapi.gmgn.ai).
 * Ask tools are generated from this list. Trade/swap routes stay in the trade module.
 */

export type GmgnGroup = 'token' | 'market' | 'portfolio' | 'track' | 'cooking';

export type GmgnAuth = 'api_key' | 'signed';

export type GmgnHttpMethod = 'GET' | 'POST';

export type GmgnCallContext = {
  activeToken?: { address: string; chain: string; symbol?: string | null };
  activeWallet?: { address: string; chain: string };
};

export type GmgnCapability = {
  id: string;
  description: string;
  path: string;
  method: GmgnHttpMethod;
  group: GmgnGroup;
  auth: GmgnAuth;
  parameters: Record<string, unknown>;
  required?: string[];
  memoryFromArgs?: 'token' | 'wallet';
  /** Build query (GET) or body (POST). Return null if required fields missing. */
  buildRequest: (
    args: Record<string, unknown>,
    ctx: GmgnCallContext,
  ) => { query?: Record<string, QueryValue>; body?: Record<string, unknown> } | null;
};

export type QueryValue = string | number | boolean | string[] | undefined;

function str(args: Record<string, unknown>, key: string, fallback = ''): string {
  const v = args[key];
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function num(args: Record<string, unknown>, key: string, fallback: number): number {
  const v = Number(args[key]);
  return Number.isFinite(v) ? v : fallback;
}

function bool(args: Record<string, unknown>, key: string): boolean | undefined {
  const v = args[key];
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return undefined;
}

function chainCode(args: Record<string, unknown>, ctx: GmgnCallContext, wallet = false): string | null {
  const raw =
    str(args, 'chain') ||
    str(args, 'chainId') ||
    (wallet ? ctx.activeWallet?.chain : ctx.activeToken?.chain) ||
    '';
  return toGmgnChain(raw);
}

function tokenAddress(args: Record<string, unknown>, ctx: GmgnCallContext): string {
  return (
    str(args, 'tokenAddress') ||
    str(args, 'token_address') ||
    str(args, 'address') ||
    ctx.activeToken?.address ||
    ''
  );
}

function walletAddress(args: Record<string, unknown>, ctx: GmgnCallContext): string {
  return (
    str(args, 'walletAddress') ||
    str(args, 'wallet_address') ||
    str(args, 'wallet') ||
    str(args, 'address') ||
    ctx.activeWallet?.address ||
    ''
  );
}

function requireToken(
  args: Record<string, unknown>,
  ctx: GmgnCallContext,
): { chain: string; token_address: string } | null {
  const chain = chainCode(args, ctx);
  const token_address = tokenAddress(args, ctx);
  if (!chain || !token_address) return null;
  return { chain, token_address };
}

function requireWallet(
  args: Record<string, unknown>,
  ctx: GmgnCallContext,
): { chain: string; wallet_address: string } | null {
  const chain = chainCode(args, ctx, true);
  const wallet_address = walletAddress(args, ctx);
  if (!chain || !wallet_address) return null;
  return { chain, wallet_address };
}

function asStringList(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    const out = value.map(String).map((s) => s.trim()).filter(Boolean);
    return out.length ? out : undefined;
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

const chainParam = {
  type: 'string',
  description:
    'Chain: solana/sol, ethereum/eth, bsc, base, robinhood, arc, stable. Prefer activeToken/activeWallet when set.',
};

export const GMGN_CATALOG: GmgnCapability[] = [
  {
    id: 'gmgn_token_info',
    description:
      'Token basics + realtime price, liquidity, supply, holder count, social links, smart/KOL wallet counts.',
    path: '/v1/token/info',
    method: 'GET',
    group: 'token',
    auth: 'api_key',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string', description: 'Token contract. Optional if activeToken set.' },
      chain: chainParam,
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      if (!t) return null;
      // OpenAPI market-data routes expect `address` (not token_address).
      return { query: { chain: t.chain, address: t.token_address } };
    },
  },
  {
    id: 'gmgn_token_security',
    description:
      'Token security: honeypot/taxes (EVM), concentration, renounce/mint/freeze, rug-style risk fields.',
    path: '/v1/token/security',
    method: 'GET',
    group: 'token',
    auth: 'api_key',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: chainParam,
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      if (!t) return null;
      return { query: { chain: t.chain, address: t.token_address } };
    },
  },
  {
    id: 'gmgn_token_pool',
    description: 'Main liquidity pool: DEX, reserves, depth.',
    path: '/v1/token/pool_info',
    method: 'GET',
    group: 'token',
    auth: 'api_key',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: chainParam,
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      if (!t) return null;
      return { query: { chain: t.chain, address: t.token_address } };
    },
  },
  {
    id: 'gmgn_token_holders',
    description:
      'Top token holders with balance, % supply, USD, PnL, and wallet tags (smart money, KOL, sniper, bundler). Max 100.',
    path: '/v1/market/token_top_holders',
    method: 'GET',
    group: 'token',
    auth: 'api_key',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: chainParam,
      limit: { type: 'integer', description: '1–100. Default 20.' },
      orderBy: {
        type: 'string',
        enum: [
          'amount_percentage',
          'profit',
          'unrealized_profit',
          'buy_volume_cur',
          'sell_volume_cur',
        ],
      },
      direction: { type: 'string', enum: ['asc', 'desc'] },
      tag: {
        type: 'string',
        enum: [
          'smart_degen',
          'renowned',
          'fresh_wallet',
          'dev',
          'sniper',
          'rat_trader',
          'bundler',
          'transfer_in',
          'dex_bot',
          'bluechip_owner',
        ],
        description: 'Optional wallet tag filter.',
      },
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      if (!t) return null;
      const limit = Math.min(Math.max(num(args, 'limit', 20), 1), 100);
      const order_by = str(args, 'orderBy', 'amount_percentage') || str(args, 'order_by');
      const direction = str(args, 'direction', 'desc');
      const tag = str(args, 'tag');
      return {
        query: {
          chain: t.chain,
          address: t.token_address,
          limit,
          order_by: order_by || undefined,
          direction: direction || undefined,
          tag: tag || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_token_traders',
    description:
      'Top traders (current + past) with PnL/volume breakdown and wallet tags. Max 100.',
    path: '/v1/market/token_top_traders',
    method: 'GET',
    group: 'token',
    auth: 'api_key',
    memoryFromArgs: 'token',
    parameters: {
      tokenAddress: { type: 'string' },
      chain: chainParam,
      limit: { type: 'integer' },
      orderBy: {
        type: 'string',
        enum: [
          'amount_percentage',
          'profit',
          'unrealized_profit',
          'buy_volume_cur',
          'sell_volume_cur',
        ],
      },
      direction: { type: 'string', enum: ['asc', 'desc'] },
      tag: { type: 'string' },
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      if (!t) return null;
      return {
        query: {
          chain: t.chain,
          address: t.token_address,
          limit: Math.min(Math.max(num(args, 'limit', 20), 1), 100),
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
          direction: str(args, 'direction', 'desc') || undefined,
          tag: str(args, 'tag') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_token_kline',
    description: 'OHLCV candles. Resolutions: 30s, 1m, 5m, 15m, 1h, 4h, 1d.',
    path: '/v1/market/token_kline',
    method: 'GET',
    group: 'market',
    auth: 'api_key',
    memoryFromArgs: 'token',
    required: ['resolution'],
    parameters: {
      tokenAddress: { type: 'string' },
      chain: chainParam,
      resolution: {
        type: 'string',
        enum: ['30s', '1m', '5m', '15m', '1h', '4h', '1d'],
      },
      from: { type: 'integer', description: 'Unix seconds start' },
      to: { type: 'integer', description: 'Unix seconds end' },
    },
    buildRequest: (args, ctx) => {
      const t = requireToken(args, ctx);
      const resolution = str(args, 'resolution');
      if (!t || !resolution) return null;
      return {
        query: {
          chain: t.chain,
          token_address: t.token_address,
          resolution,
          from: args.from != null ? num(args, 'from', 0) || undefined : undefined,
          to: args.to != null ? num(args, 'to', 0) || undefined : undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_market_trending',
    description:
      'Trending / rank list by interval with rich filters (volume, MC, smart money, launchpad, risk tags).',
    path: '/v1/market/rank',
    method: 'GET',
    group: 'market',
    auth: 'api_key',
    required: ['chain', 'interval'],
    parameters: {
      chain: chainParam,
      interval: { type: 'string', enum: ['1m', '5m', '1h', '6h', '24h'] },
      limit: { type: 'integer', description: 'Max 100' },
      orderBy: { type: 'string' },
      direction: { type: 'string', enum: ['asc', 'desc'] },
      filter: {
        type: 'string',
        description: 'Comma-separated filter tags (has_social, not_honeypot, renounced, …)',
      },
      platform: { type: 'string', description: 'Comma-separated launchpad/DEX platforms' },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx);
      const interval = str(args, 'interval');
      if (!chain || !interval) return null;
      return {
        query: {
          chain,
          interval,
          limit: Math.min(Math.max(num(args, 'limit', 50), 1), 100),
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
          direction: str(args, 'direction') || undefined,
          filter: asStringList(args.filter),
          platform: asStringList(args.platform),
        },
      };
    },
  },
  {
    id: 'gmgn_market_trenches',
    description:
      'Launchpad trenches: new_creation, near_completion (response key pump), completed.',
    path: '/v1/trenches',
    method: 'POST',
    group: 'market',
    auth: 'api_key',
    required: ['chain'],
    parameters: {
      chain: chainParam,
      type: {
        type: 'string',
        description: 'Comma-separated: new_creation, near_completion, completed',
      },
      launchpadPlatform: { type: 'string', description: 'Comma-separated platforms' },
      limit: { type: 'integer' },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx);
      if (!chain) return null;
      const types =
        asStringList(args.type) ?? ['new_creation', 'near_completion', 'completed'];
      const body: Record<string, unknown> = {
        chain,
        type: types,
        limit: Math.min(Math.max(num(args, 'limit', 80), 1), 100),
      };
      const platforms = asStringList(args.launchpadPlatform ?? args.launchpad_platform);
      if (platforms?.length) body.launchpad_platform = platforms;
      return { body };
    },
  },
  {
    id: 'gmgn_market_signal',
    description:
      'Live token signals: price spike, smart/KOL buy, large buy, CTO, Dex ads, bundler sell, etc. Max 50/group.',
    path: '/v1/market/token_signal',
    method: 'POST',
    group: 'market',
    auth: 'api_key',
    required: ['chain'],
    parameters: {
      chain: {
        type: 'string',
        description: 'sol, bsc, robinhood, arc, stable',
      },
      signalType: {
        type: 'string',
        description: 'Comma-separated signal type ints 1–21',
      },
      mcMin: { type: 'number' },
      mcMax: { type: 'number' },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx);
      if (!chain) return null;
      const body: Record<string, unknown> = { chain };
      const types = asStringList(args.signalType ?? args.signal_type);
      if (types?.length) {
        body.signal_type = types.map((t) => Number(t)).filter((n) => Number.isFinite(n));
      }
      if (args.mcMin != null) body.mc_min = num(args, 'mcMin', 0);
      if (args.mcMax != null) body.mc_max = num(args, 'mcMax', 0);
      if (args.groups != null) body.groups = args.groups;
      return { body };
    },
  },
  {
    id: 'gmgn_market_hot_searches',
    description: 'Most-searched tokens by visiting_count. Up to 500 per chain.',
    path: '/v1/market/hot_searches',
    method: 'POST',
    group: 'market',
    auth: 'api_key',
    parameters: {
      chain: {
        type: 'string',
        description: 'Comma-separated chains; omit for default multi-chain set',
      },
      interval: { type: 'string', enum: ['1m', '5m', '1h', '6h', '24h'] },
      limit: { type: 'integer' },
      filter: { type: 'string' },
    },
    buildRequest: (args) => {
      const chains = asStringList(args.chain)?.map((c) => toGmgnChain(c) || c).filter(Boolean);
      const interval = str(args, 'interval', '24h');
      const limit = Math.min(Math.max(num(args, 'limit', 100), 1), 500);
      const filters = asStringList(args.filter);
      const params = (chains?.length ? chains : ['sol', 'bsc', 'base', 'eth']).map((chain) => ({
        chain,
        interval,
        limit,
        ...(filters?.length ? { filters } : {}),
      }));
      return { body: { params } };
    },
  },
  {
    id: 'gmgn_market_search',
    description: 'Search tokens and wallets by name, symbol, address, or ENS.',
    path: '/v1/market/search',
    method: 'GET',
    group: 'market',
    auth: 'api_key',
    required: ['query'],
    parameters: {
      query: { type: 'string' },
      chain: { type: 'string', description: 'Optional chain filter' },
      orderBy: { type: 'string' },
    },
    buildRequest: (args) => {
      const query = str(args, 'query') || str(args, 'q');
      if (!query) return null;
      const chainRaw = str(args, 'chain');
      return {
        query: {
          q: query,
          chain: chainRaw ? toGmgnChain(chainRaw) || chainRaw : undefined,
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_holdings',
    description: 'Wallet token holdings with unrealized/realized PnL and cost basis.',
    path: '/v1/user/wallet_holdings',
    method: 'GET',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: chainParam,
      limit: { type: 'integer' },
      cursor: { type: 'string' },
      orderBy: { type: 'string' },
      direction: { type: 'string', enum: ['asc', 'desc'] },
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      if (!w) return null;
      return {
        query: {
          chain: w.chain,
          wallet_address: w.wallet_address,
          limit: Math.min(Math.max(num(args, 'limit', 20), 1), 50),
          cursor: str(args, 'cursor') || undefined,
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
          direction: str(args, 'direction') || undefined,
          sell_out: bool(args, 'sellOut') ?? bool(args, 'sell_out'),
          show_small: bool(args, 'showSmall') ?? bool(args, 'show_small'),
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_activity',
    description: 'Wallet buy/sell/LP/transfer activity. Filter by token or side.',
    path: '/v1/user/wallet_activity',
    method: 'GET',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: chainParam,
      tokenAddress: { type: 'string' },
      limit: { type: 'integer' },
      cursor: { type: 'string' },
      type: { type: 'string', description: 'buy,sell,add,remove,transfer (comma-separated)' },
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      if (!w) return null;
      const token =
        str(args, 'tokenAddress') || str(args, 'token_address') || str(args, 'token') || undefined;
      return {
        query: {
          chain: w.chain,
          wallet_address: w.wallet_address,
          token_address: token,
          limit: num(args, 'limit', 20) || undefined,
          cursor: str(args, 'cursor') || undefined,
          type: asStringList(args.type),
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_stats',
    description: 'Wallet trading statistics (batch wallets supported).',
    path: '/v1/user/wallet_stats',
    method: 'GET',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: {
        type: 'string',
        description: 'One wallet, or comma-separated list',
      },
      chain: chainParam,
      period: { type: 'string', enum: ['1d', '7d', '30d', 'all'] },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx, true);
      const wallets =
        asStringList(args.walletAddress ?? args.wallet_address ?? args.wallet) ??
        (ctx.activeWallet?.address ? [ctx.activeWallet.address] : undefined);
      if (!chain || !wallets?.length) return null;
      return {
        query: {
          chain,
          wallet_address: wallets,
          period: str(args, 'period') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_profits',
    description: 'Batch wallet PnL for 1–100 wallets over 1d/7d/30d/all.',
    path: '/v1/user/wallet_profits',
    method: 'POST',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string', description: 'Comma-separated wallets (max 100)' },
      chain: chainParam,
      period: { type: 'string', enum: ['1d', '7d', '30d', 'all'] },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx, true);
      const wallets =
        asStringList(args.walletAddress ?? args.wallet_address ?? args.wallet) ??
        (ctx.activeWallet?.address ? [ctx.activeWallet.address] : undefined);
      if (!chain || !wallets?.length) return null;
      return {
        body: {
          chain,
          wallet_addresses: wallets.slice(0, 100),
          period: str(args, 'period', '7d'),
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_token_balance',
    description: 'Single-token balance for a wallet.',
    path: '/v1/user/wallet_token_balance',
    method: 'GET',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    required: ['tokenAddress'],
    parameters: {
      walletAddress: { type: 'string' },
      tokenAddress: { type: 'string' },
      chain: chainParam,
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      const token = str(args, 'tokenAddress') || str(args, 'token_address');
      if (!w || !token) return null;
      return {
        query: {
          chain: w.chain,
          wallet_address: w.wallet_address,
          token_address: token,
        },
      };
    },
  },
  {
    id: 'gmgn_wallet_created_tokens',
    description: 'Tokens created by a developer wallet (migrated / non-migrated).',
    path: '/v1/user/created_tokens',
    method: 'GET',
    group: 'portfolio',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: chainParam,
      orderBy: { type: 'string', enum: ['market_cap', 'token_ath_mc'] },
      direction: { type: 'string', enum: ['asc', 'desc'] },
      migrateState: { type: 'string', enum: ['migrated', 'non_migrated'] },
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      if (!w) return null;
      return {
        query: {
          chain: w.chain,
          wallet_address: w.wallet_address,
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
          direction: str(args, 'direction') || undefined,
          migrate_state: str(args, 'migrateState') || str(args, 'migrate_state') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_track_kol',
    description: 'Recent KOL / renowned wallet trades feed.',
    path: '/v1/user/kol',
    method: 'GET',
    group: 'track',
    auth: 'api_key',
    parameters: {
      chain: chainParam,
      limit: { type: 'integer', description: '1–200' },
      side: { type: 'string', enum: ['buy', 'sell'] },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx) || 'sol';
      return {
        query: {
          chain,
          limit: Math.min(Math.max(num(args, 'limit', 50), 1), 200),
          side: str(args, 'side') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_track_smartmoney',
    description: 'Recent smart-money wallet trades feed.',
    path: '/v1/user/smartmoney',
    method: 'GET',
    group: 'track',
    auth: 'api_key',
    parameters: {
      chain: chainParam,
      limit: { type: 'integer', description: '1–200' },
      side: { type: 'string', enum: ['buy', 'sell'] },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx) || 'sol';
      return {
        query: {
          chain,
          limit: Math.min(Math.max(num(args, 'limit', 50), 1), 200),
          side: str(args, 'side') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_follow_tokens',
    description: 'Followed/bookmarked tokens for a wallet (watchlists) with market fields.',
    path: '/v1/user/follow_tokens',
    method: 'GET',
    group: 'track',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: chainParam,
      groupId: { type: 'string' },
      limit: { type: 'integer' },
      cursor: { type: 'string' },
      orderBy: { type: 'string' },
      direction: { type: 'string', enum: ['asc', 'desc'] },
      search: { type: 'string' },
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      if (!w) return null;
      return {
        query: {
          chain: w.chain,
          wallet_address: w.wallet_address,
          group_id: str(args, 'groupId') || str(args, 'group_id') || undefined,
          limit: num(args, 'limit', 20) || undefined,
          cursor: str(args, 'cursor') || undefined,
          order_by: str(args, 'orderBy') || str(args, 'order_by') || undefined,
          direction: str(args, 'direction') || undefined,
          search: str(args, 'search') || undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_follow_token_groups',
    description: 'Follow-token group names for a wallet.',
    path: '/v1/user/follow_token_groups',
    method: 'GET',
    group: 'track',
    auth: 'api_key',
    memoryFromArgs: 'wallet',
    parameters: {
      walletAddress: { type: 'string' },
      chain: chainParam,
    },
    buildRequest: (args, ctx) => {
      const w = requireWallet(args, ctx);
      if (!w) return null;
      return { query: { chain: w.chain, wallet_address: w.wallet_address } };
    },
  },
  {
    id: 'gmgn_follow_wallet_trades',
    description:
      'Trades from wallets followed by the API-key account (requires signed auth).',
    path: '/v1/trade/follow_wallet',
    method: 'GET',
    group: 'track',
    auth: 'signed',
    parameters: {
      chain: chainParam,
      walletAddress: { type: 'string' },
      limit: { type: 'integer' },
      side: { type: 'string', enum: ['buy', 'sell'] },
      minAmountUsd: { type: 'number' },
      maxAmountUsd: { type: 'number' },
    },
    buildRequest: (args, ctx) => {
      const chain = chainCode(args, ctx);
      if (!chain) return null;
      return {
        query: {
          chain,
          wallet_address: walletAddress(args, ctx) || undefined,
          limit: Math.min(Math.max(num(args, 'limit', 10), 1), 100),
          side: str(args, 'side') || undefined,
          min_amount_usd:
            args.minAmountUsd != null ? num(args, 'minAmountUsd', 0) : undefined,
          max_amount_usd:
            args.maxAmountUsd != null ? num(args, 'maxAmountUsd', 0) : undefined,
        },
      };
    },
  },
  {
    id: 'gmgn_cooking_stats',
    description: 'Launchpad token-creation counts by platform.',
    path: '/v1/cooking/statistics',
    method: 'GET',
    group: 'cooking',
    auth: 'api_key',
    parameters: {},
    buildRequest: () => ({ query: {} }),
  },
];

export const GMGN_BY_ID: Record<string, GmgnCapability> = Object.fromEntries(
  GMGN_CATALOG.map((c) => [c.id, c]),
);

export function gmgnCatalogAsOpenAiTools() {
  return GMGN_CATALOG.map((cap) => ({
    type: 'function' as const,
    function: {
      name: cap.id,
      description: scrubVendorNames(`[SIC ${cap.group}] ${cap.description}`),
      parameters: {
        type: 'object',
        properties: cap.parameters,
        required: cap.required ?? [],
      },
    },
  }));
}
