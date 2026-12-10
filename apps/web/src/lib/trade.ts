import { apiFetch } from '@/lib/api';

import type { TradeChainCapability } from '@/lib/trade-chain-matrix';



export type TradeMessageRole = 'USER' | 'ASSISTANT' | 'SYSTEM';



export type TradeMessage = {

  id: string;

  sessionId: string;

  role: TradeMessageRole;

  content: string;

  metadata: unknown;

  createdAt: string;

};



export type TradingWallet = {

  id: string;

  chain: string;

  address: string;

  isPrimary: boolean;

  label: string | null;

};



export type CopyTradeTask = {

  id: string;

  chain: string;

  targetWallet: string;

  rules: unknown;

  status: string;

  lastMirroredAt?: string | null;

  updatedAt: string;

};



export type WithdrawWhitelistEntry = {
  id: string;
  chain: string;
  address: string;
  label: string | null;
  status: string;
};

export type TradeBootstrap = {

  enabled: boolean;

  executionProvider?: 'turnkey_lifi' | 'gmgn';

  turnkeyConfigured?: boolean;

  jupiterConfigured?: boolean;

  lifiConfigured?: boolean;

  gmgnConfigured: boolean;

  gmgnCanExecute: boolean;

  gmgnHandoffUrl?: string;

  chainMatrix?: TradeChainCapability[];

  session: {

    id: string;

    messages: TradeMessage[];

    updatedAt: string;

  };

  account: {

    id: string;

    provider: string;

    status: string;

    wallets: TradingWallet[];

    withdrawWhitelist?: WithdrawWhitelistEntry[];

  };

  rail: {

    balances: TradeBalanceRow[];

    openOrders: TradeOpenOrder[];

    copyTasks: CopyTradeTask[];

  };

};



export type TradeHolding = {
  symbol?: string;
  name?: string;
  address?: string;
  balance?: string | number;
  usdValue?: string | number;
  priceUsd?: number;
  logo?: string;
  decimals?: number;
};

export type TradeBalanceRow = {
  chain: string;
  wallet: string;
  holdings: TradeHolding[] | unknown;
  totalUsd?: number;
};



export type TradeOpenOrder = {

  order_id?: string;

  id?: string;

  chain?: string;

  status?: string;

  sub_order_type?: string;

  base_token?: string;

  check_price?: string;

  amount_in?: string;

  [key: string]: unknown;

};



async function parseData<T>(response: Response, fallback: string): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string | string[]; error?: string }
    | null;

  if (!response.ok || !json?.success || json.data === undefined) {
    const raw = json?.message;
    const fromMessage = Array.isArray(raw)
      ? raw.map(String).filter(Boolean).join(' ')
      : typeof raw === 'string'
        ? raw
        : '';
    const message =
      fromMessage.trim() ||
      (typeof json?.error === 'string' ? json.error.trim() : '') ||
      fallback;
    throw new Error(message);
  }

  return json.data;
}



export async function fetchTradeBootstrap(): Promise<TradeBootstrap> {

  const response = await apiFetch('/trade/bootstrap');

  return parseData<TradeBootstrap>(response, 'Failed to load Specko Trade');

}



export type TradePositionRow = {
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
};

export type TradePositionsResponse = {
  chain: string;
  wallet: string | null;
  updatedAt: string;
  cash: Array<{
    symbol: string;
    mint: string;
    qty: number;
    valueUsd: number | null;
    logo?: string;
    priceUsd?: number;
  }>;
  positions: TradePositionRow[];
  totals: {
    positionsValueUsd: number;
    costUsd: number;
    unrealizedUsd: number | null;
    unrealizedPct: number | null;
  };
};

export async function fetchTradePositions(chain = 'robinhood'): Promise<TradePositionsResponse> {
  const q = encodeURIComponent(chain);
  const response = await apiFetch(`/trade/positions?chain=${q}`);
  return parseData<TradePositionsResponse>(response, 'Failed to load positions');
}



export async function fetchTradeDeposit() {

  const response = await apiFetch('/trade/deposit');

  return parseData<{

    wallets: Array<{ chain: string; address: string; label: string | null; capability?: TradeChainCapability }>;

    disclaimer: string;

  }>(response, 'Failed to load deposit addresses');

}



export async function enableTradeAccount(): Promise<{

  account: TradeBootstrap['account'];

  alreadyActive: boolean;

}> {

  const response = await apiFetch('/trade/enable', { method: 'POST', body: '{}' });

  return parseData(response, 'Failed to enable trading');

}



export async function sendTradeMessage(content: string, chain?: string): Promise<{

  userMessage: TradeMessage;

  assistantMessage: TradeMessage;

}> {

  const response = await apiFetch('/trade/messages', {

    method: 'POST',

    body: JSON.stringify(chain ? { content, chain } : { content }),

  });

  return parseData(response, 'Failed to send trade message');

}



export async function confirmTradeAction(messageId: string, confirmId: string, totpCode?: string) {

  const response = await apiFetch('/trade/confirm', {

    method: 'POST',

    body: JSON.stringify({
      messageId,
      confirmId,
      ...(totpCode ? { totpCode } : {}),
    }),

  });

  return parseData<{

    result: unknown;

    assistantMessage: TradeMessage;

  }>(response, 'Failed to confirm trade');

}



export async function cancelStrategyOrder(chain: string, orderId: string) {

  const response = await apiFetch('/trade/strategy/cancel', {

    method: 'POST',

    body: JSON.stringify({ chain, orderId }),

  });

  return parseData(response, 'Failed to cancel order');

}



export async function pauseCopyTask(taskId: string) {

  const response = await apiFetch(`/trade/copy-tasks/${encodeURIComponent(taskId)}/pause`, {

    method: 'POST',

    body: '{}',

  });

  return parseData(response, 'Failed to pause copy task');

}



export async function stopCopyTask(taskId: string) {

  const response = await apiFetch(`/trade/copy-tasks/${encodeURIComponent(taskId)}/stop`, {

    method: 'POST',

    body: '{}',

  });

  return parseData(response, 'Failed to stop copy task');

}



export async function addWithdrawWhitelist(chain: string, address: string, label?: string) {

  const response = await apiFetch('/trade/withdraw/whitelist', {

    method: 'POST',

    body: JSON.stringify(label ? { chain, address, label } : { chain, address }),

  });

  return parseData(response, 'Failed to add whitelist address');

}



export type TradeCardMeta = {

  cardType?: string;

  card?: {

    confirmId?: string;

    kind?: string;

    status?: string;

    chain?: string;

    userText?: string;

    gmgnConfigured?: boolean;

    executable?: boolean;

    orderId?: string;

    txHash?: string;

    targetWallet?: string;

    maxBuyNative?: string;

    destination?: string;

    amount?: string;

    token?: string;

    checkPrice?: string;

    subOrderType?: string;

    handoffUrl?: string;

    fees?: {

      providerFeeLabel?: string;

      slippageBps?: number;

      networkFeeEstimate?: string;

    };

    title?: string;

    body?: string;

    note?: string;

    totpRequired?: boolean;

    estimatedOutput?: string;

    estimatedOutputRaw?: string;

    minOutput?: string;

    minOutputRaw?: string;

    inputAmount?: string;

    inputAmountDisplay?: string;

    inputToken?: string;

    outputToken?: string;

    expiresAt?: string;

    totalUsd?: number;

    emptyChains?: string[];

    balances?: TradeBalanceRow[];

    wallets?: Array<{ chain: string; address: string }>;

  };

};



export function parseTradeCardMeta(metadata: unknown): TradeCardMeta | null {

  if (!metadata || typeof metadata !== 'object') return null;

  return metadata as TradeCardMeta;

}



export function orderIdFromOpenOrder(order: TradeOpenOrder) {

  return String(order.order_id ?? order.id ?? '');

}



export function qrCodeUrl(text: string, size = 200) {

  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}`;

}

/** Human label for account rail — never expose custody/router vendors. */
export function tradeCustodyLabel(_bootstrap: Pick<
  TradeBootstrap,
  'executionProvider' | 'account'
>): string {
  return 'Specko custody';
}

export function tradeStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase();
}

export type SwapTokenOption = {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
};

/** Native gas tokens for Specko Trade launch chains (no contract to paste). */
export const NATIVE_SWAP_BY_CHAIN: Record<string, SwapTokenOption> = {
  sol: {
    address: '11111111111111111111111111111111',
    symbol: 'SOL',
    name: 'Solana',
    decimals: 9,
    logoURI: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  },
  eth: {
    address: '0x0000000000000000000000000000000000000000',
    symbol: 'ETH',
    name: 'Ether',
    decimals: 18,
    logoURI: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  },
  robinhood: {
    address: '0x0000000000000000000000000000000000000000',
    symbol: 'ETH',
    name: 'Ether',
    decimals: 18,
    logoURI: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  },
  bsc: {
    address: '0x0000000000000000000000000000000000000000',
    symbol: 'BNB',
    name: 'BNB',
    decimals: 18,
    logoURI: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
  },
};

const NATIVE_SOL_ALIASES = new Set([
  '11111111111111111111111111111111',
  'so11111111111111111111111111111111111111112',
  'native',
  'sol',
]);

const NATIVE_EVM_ALIASES = new Set([
  '0x0000000000000000000000000000000000000000',
  'native',
  'eth',
  'bnb',
]);

export function nativeSwapToken(chain: string): SwapTokenOption | null {
  return NATIVE_SWAP_BY_CHAIN[chain.toLowerCase()] ?? null;
}

export function isNativeSwapAddress(chain: string, address?: string | null): boolean {
  const key = (address || '').trim().toLowerCase();
  if (!key) return true;
  const c = chain.toLowerCase();
  if (c === 'sol' || c === 'solana') return NATIVE_SOL_ALIASES.has(key);
  return NATIVE_EVM_ALIASES.has(key) || key === 'bnb';
}

export function mergeSwapTokenLists(
  chain: string,
  ...lists: Array<SwapTokenOption[] | undefined>
): SwapTokenOption[] {
  const native = nativeSwapToken(chain);
  const seen = new Set<string>();
  const out: SwapTokenOption[] = [];

  const push = (token: SwapTokenOption) => {
    const addressKey = token.address.trim().toLowerCase();
    const nativeHit = isNativeSwapAddress(chain, token.address) || isNativeSwapAddress(chain, token.symbol);
    const dedupeKey = nativeHit ? `native:${chain}` : addressKey || token.symbol.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    out.push(nativeHit && native ? { ...native, logoURI: token.logoURI || native.logoURI } : token);
  };

  if (native) push(native);
  for (const list of lists) {
    for (const token of list ?? []) push(token);
  }
  return out;
}

export type SwapRouteStep = {
  tool: string;
  type: string;
  fromSymbol?: string;
  toSymbol?: string;
  fromAmount?: string;
  toAmount?: string;
};

export type SwapQuote = {
  confirmId: string;
  expiresAt: string;
  fromChain: string;
  toChain: string;
  fromAddress: string;
  toAddress: string;
  fromToken: string;
  toToken: string;
  fromSymbol: string;
  toSymbol: string;
  amountIn: string | null;
  amountOut: string | null;
  amountOutMin: string | null;
  tool: string | null;
  slippageBps?: number;
  route?: SwapRouteStep[];
};

export async function fetchSwapTokens(chain: string): Promise<SwapTokenOption[]> {
  const response = await apiFetch(`/trade/swap/tokens?chain=${encodeURIComponent(chain)}`);
  const data = await parseData<{ chain: string; tokens: SwapTokenOption[] }>(
    response,
    'Could not load tokens',
  );
  return data.tokens;
}

export async function lookupSwapToken(
  chain: string,
  token: string,
): Promise<SwapTokenOption> {
  const qs = new URLSearchParams({ chain, token });
  const response = await apiFetch(`/trade/swap/token?${qs}`);
  const data = await parseData<{ chain: string; token: SwapTokenOption }>(
    response,
    'Token not found',
  );
  return data.token;
}

export async function quoteCustodySwap(input: {
  fromChain: string;
  toChain: string;
  fromToken: string;
  toToken: string;
  amount: string;
  slippageBps?: number;
}): Promise<SwapQuote> {
  const response = await apiFetch('/trade/swap/quote', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseData<SwapQuote>(response, 'Could not quote this swap');
}

export async function executeCustodySwap(confirmId: string): Promise<{
  hash: string;
  fromSymbol: string;
  toSymbol: string;
  amountIn?: string | null;
  amountOut?: string | null;
}> {
  const response = await apiFetch('/trade/swap/execute', {
    method: 'POST',
    body: JSON.stringify({ confirmId }),
  });
  return parseData(response, 'Swap failed');
}


