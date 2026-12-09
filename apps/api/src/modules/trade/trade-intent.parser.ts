import { GMGN_CHAIN_CURRENCIES } from './providers/gmgn-execution.provider';

export type ParsedSwapIntent = {
  chain: string;
  side: 'buy' | 'sell';
  amountRaw: string;
  amountKind: 'native' | 'percent';
  tokenAddress?: string;
  tokenSymbol?: string;
  slippageBps: number;
};

const EVM_ADDRESS = /\b(0x[a-fA-F0-9]{40})\b/;
const SOL_ADDRESS = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/;

export function parseSwapIntent(text: string, chainHint?: string): ParsedSwapIntent | null {
  const lower = text.toLowerCase();
  if (!/\b(buy|sell|swap)\b/.test(lower)) return null;

  // Do not treat limit/strategy phrases as market swaps.
  if (
    /\blimit\b/.test(lower) ||
    /\b(buy low|buy high|sell limit|limit buy|limit sell)\b/.test(lower) ||
    /\b(take profit|tp\b|stop loss|sl\b|trailing|smart trade)\b/.test(lower)
  ) {
    return null;
  }

  const side: 'buy' | 'sell' = /\bsell\b/.test(lower) ? 'sell' : 'buy';
  const chain = detectChain(lower, chainHint);
  const slippageMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*slippage|slippage\s*(\d+(?:\.\d+)?)\s*%/);
  const slippageBps = slippageMatch
    ? Math.round(Number(slippageMatch[1] || slippageMatch[2]) * 100)
    : 100;

  const percentMatch = lower.match(/(\d+(?:\.\d+)?)\s*%/);
  if (side === 'sell' && percentMatch && !lower.includes('slippage')) {
    const resolved = resolveSwapToken(text, chain);
    return {
      chain,
      side,
      amountRaw: String(Math.round(Number(percentMatch[1]))),
      amountKind: 'percent',
      tokenAddress: resolved?.address,
      tokenSymbol: resolved?.symbol,
      slippageBps,
    };
  }

  const amountMatch = lower.match(
    /(\d+(?:\.\d+)?)\s*(sol|eth|bnb|usdc|usdt|usdg)\b/i,
  );
  if (!amountMatch) return null;

  const amount = amountMatch[1];
  const unit = amountMatch[2].toLowerCase();
  const amountRaw = toSmallestUnit(amount, unit, chain);
  if (!amountRaw) return null;

  const resolved = resolveSwapToken(text, chain, unit);
  return {
    chain,
    side,
    amountRaw,
    amountKind: 'native',
    tokenAddress: resolved?.address,
    tokenSymbol: resolved?.symbol,
    slippageBps,
  };
}

function detectChain(text: string, hint?: string) {
  if (hint) return hint.toLowerCase();
  if (/\b(robinhood|hood chain|rh chain)\b/.test(text)) return 'robinhood';
  if (/\b(bsc|bnb)\b/.test(text)) return 'bsc';
  if (/\b(base)\b/.test(text)) return 'base';
  if (/\b(ethereum|eth chain)\b/.test(text)) return 'eth';
  if (/\b(solana|sol)\b/.test(text)) return 'sol';
  return 'sol';
}

function extractTokenAddress(text: string) {
  const evm = text.match(EVM_ADDRESS)?.[1];
  if (evm) return evm;
  const sol = text.match(SOL_ADDRESS)?.[1];
  return sol;
}

/** Map ticker / mint in the phrase to a chain token address. */
function resolveSwapToken(
  text: string,
  chain: string,
  /** Spend unit from "0.001 SOL …" — not the buy/sell asset when phrased "of USDC". */
  spendUnit?: string,
): { address: string; symbol: string } | null {
  const fromAddress = extractTokenAddress(text);
  if (fromAddress) {
    const known = knownTokenByAddress(chain, fromAddress);
    return { address: fromAddress, symbol: known?.symbol ?? shortTokenLabel(fromAddress) };
  }

  const lower = text.toLowerCase();
  const ofMatch = lower.match(
    /\b(?:of|for|into|to)\s+(usdc|usdt|usdg|sol|eth|bnb|weth|wbnb)\b/i,
  );
  const bareMatch = lower.match(/\b(usdc|usdt|usdg)\b/i);
  const symbolRaw = (ofMatch?.[1] ?? bareMatch?.[1] ?? '').toLowerCase();
  if (!symbolRaw) return null;
  // "Buy 10 USDC of …" — USDC is the spend unit, not the output token.
  if (spendUnit && symbolRaw === spendUnit && !ofMatch) return null;

  const resolved = knownTokenAddress(chain, symbolRaw);
  if (!resolved) return null;
  return resolved;
}

/**
 * Launch-chain cash / wrap tickers for chat swaps.
 * Robinhood: USDC aliases to USDG (chain stable).
 */
function knownTokenAddress(
  chain: string,
  symbol: string,
): { address: string; symbol: string } | null {
  const c = chain.toLowerCase() === 'ethereum' ? 'eth' : chain.toLowerCase();
  const s = symbol.toLowerCase();
  const currencies = GMGN_CHAIN_CURRENCIES[c];

  if (s === 'sol' && c === 'sol') {
    return { address: currencies?.native ?? 'So11111111111111111111111111111111111111112', symbol: 'SOL' };
  }
  if (s === 'eth' && (c === 'eth' || c === 'robinhood' || c === 'base')) {
    return {
      address: currencies?.native ?? '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
    };
  }
  if ((s === 'bnb' || s === 'wbnb') && c === 'bsc') {
    if (s === 'wbnb') {
      return { address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', symbol: 'WBNB' };
    }
    return {
      address: currencies?.native ?? '0x0000000000000000000000000000000000000000',
      symbol: 'BNB',
    };
  }

  if (s === 'usdc') {
    if (c === 'robinhood') {
      // Chain stable is USDG; accept "USDC" as alias in chat.
      return { address: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168', symbol: 'USDG' };
    }
    if (currencies?.usdc) return { address: currencies.usdc, symbol: 'USDC' };
    return null;
  }

  if (s === 'usdt') {
    if (c === 'sol') return { address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT' };
    if (c === 'eth') return { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT' };
    if (c === 'bsc') return { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT' };
    if (c === 'base') return { address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', symbol: 'USDT' };
    return null;
  }

  if (s === 'usdg') {
    if (c === 'robinhood') {
      return { address: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168', symbol: 'USDG' };
    }
    return null;
  }

  if (s === 'weth') {
    if (c === 'eth') return { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH' };
    if (c === 'robinhood') return { address: '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73', symbol: 'WETH' };
    if (c === 'base') return { address: '0x4200000000000000000000000000000000000006', symbol: 'WETH' };
    return null;
  }

  return null;
}

function knownTokenByAddress(chain: string, address: string) {
  const c = chain.toLowerCase() === 'ethereum' ? 'eth' : chain.toLowerCase();
  const currencies = GMGN_CHAIN_CURRENCIES[c];
  if (currencies?.native === address) {
    return { symbol: c === 'bsc' ? 'BNB' : c === 'sol' ? 'SOL' : 'ETH' };
  }
  if (currencies?.usdc === address) return { symbol: 'USDC' };
  if (address.startsWith('0x')) {
    const key = address.toLowerCase();
    if (currencies?.native?.toLowerCase() === key) {
      return { symbol: c === 'bsc' ? 'BNB' : 'ETH' };
    }
    if (currencies?.usdc?.toLowerCase() === key) return { symbol: 'USDC' };
    if (key === '0x5fc5360d0400a0fd4f2af552add042d716f1d168') return { symbol: 'USDG' };
    if (key === '0xdac17f958d2ee523a2206206994597c13d831ec7') return { symbol: 'USDT' };
    if (key === '0x55d398326f99059ff775485246999027b3197955') return { symbol: 'USDT' };
    if (key === '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2') return { symbol: 'WETH' };
    if (key === '0x0bd7d308f8e1639fab988df18a8011f41eacad73') return { symbol: 'WETH' };
    if (key === '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c') return { symbol: 'WBNB' };
  }
  if (address === 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v') return { symbol: 'USDC' };
  if (address === 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB') return { symbol: 'USDT' };
  return null;
}

function shortTokenLabel(address: string) {
  if (address.startsWith('0x') && address.length >= 10) return `${address.slice(2, 6)}…`.toUpperCase();
  return address.length > 8 ? `${address.slice(0, 4)}…` : address;
}

function toSmallestUnit(amount: string, unit: string, chain: string) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (unit === 'sol') return String(Math.round(value * 1e9));
  if (unit === 'bnb' || unit === 'eth') return String(BigInt(Math.round(value * 1e18)));
  if (unit === 'usdc' || unit === 'usdg') {
    return String(Math.round(value * 10 ** 6));
  }
  if (unit === 'usdt') {
    // Solana/Eth USDT = 6; BSC USDT = 18
    const decimals = chain.toLowerCase() === 'bsc' ? 18 : 6;
    if (decimals === 18) return String(BigInt(Math.round(value * 1e18)));
    return String(Math.round(value * 10 ** 6));
  }
  return null;
}

export type ParsedStrategyIntent = {
  chain: string;
  action: 'create' | 'cancel';
  orderType: 'limit_order' | 'smart_trade';
  subOrderType: string;
  tokenAddress?: string;
  checkPrice?: string;
  /** Spend/sell amount in smallest units when a quote asset size was given. */
  amountRaw?: string;
  amountPercent?: number;
  /** Unit from the size phrase (sol/usdc/eth/usdg) — used to pick spend mint. */
  amountUnit?: string;
  orderId?: string;
  slippageBps: number;
  conditionOrders?: Record<string, unknown>[];
};

export type ParsedCopyIntent = {
  chain: string;
  targetWallet: string;
  maxBuyNative?: string;
  rules: Record<string, unknown>;
};

export type ParsedWithdrawIntent = {
  chain: string;
  token?: string;
  amount?: string;
  destination?: string;
};

export function parseCancelIntent(text: string, chainHint?: string): ParsedStrategyIntent | null {
  const lower = text.toLowerCase();
  if (!/\b(cancel|remove)\b/.test(lower) || !/\border\b/.test(lower)) return null;
  const orderId =
    text.match(/\border\s+([a-zA-Z0-9_-]{6,})\b/i)?.[1] ??
    text.match(/\b([a-f0-9-]{24,})\b/i)?.[1];
  if (!orderId) return null;
  return {
    chain: detectChain(lower, chainHint),
    action: 'cancel',
    orderType: 'limit_order',
    subOrderType: 'buy_low',
    orderId,
    slippageBps: 100,
  };
}

export function parseStrategyIntent(text: string, chainHint?: string): ParsedStrategyIntent | null {
  const cancel = parseCancelIntent(text, chainHint);
  if (cancel) return cancel;

  const lower = text.toLowerCase();
  const hasStrategy =
    /\blimit\b/.test(lower) ||
    /\b(buy low|buy high|sell limit|limit buy|limit sell)\b/.test(lower) ||
    /\b(take profit|tp\b|stop loss|sl\b|trailing|smart trade)\b/.test(lower);
  if (!hasStrategy) return null;

  const chain = detectChain(lower, chainHint);
  const tokenAddress = extractTokenAddress(text);
  const slippageMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*slippage|slippage\s*(\d+(?:\.\d+)?)\s*%/);
  const slippageBps = slippageMatch
    ? Math.round(Number(slippageMatch[1] || slippageMatch[2]) * 100)
    : 100;

  const priceMatch =
    lower.match(/(?:at|@|price)\s*\$?\s*(\d+(?:\.\d+)?(?:e-?\d+)?)/) ??
    lower.match(/\$\s*(\d+(?:\.\d+)?(?:e-?\d+)?)/) ??
    lower.match(/(\d+(?:\.\d+)?(?:e-?\d+)?)\s*(?:usd|usdc)\b/);
  const checkPrice = priceMatch?.[1];

  const percentMatch = lower.match(/(\d+(?:\.\d+)?)\s*%/);
  const amountMatch = lower.match(/(\d+(?:\.\d+)?)\s*(sol|eth|bnb|usdc|usdt|usdg)\b/i);

  let subOrderType = 'buy_low';
  if (
    /\bbuy high\b/.test(lower) ||
    /\bsell limit\b/.test(lower) ||
    /\blimit sell\b/.test(lower)
  ) {
    subOrderType = 'buy_high';
  }
  if (/\blimit buy\b/.test(lower) || /\bbuy low\b/.test(lower)) {
    subOrderType = 'buy_low';
  }
  if (/\btake profit\b|\btp\b/.test(lower)) subOrderType = 'take_profit';
  if (/\bstop loss\b|\bsl\b/.test(lower)) subOrderType = 'stop_loss';
  if (/\btrailing\b/.test(lower) && /\btp\b|\bprofit\b/.test(lower)) subOrderType = 'profit_stop_trace';
  if (/\btrailing\b/.test(lower) && /\bsl\b|\bloss\b/.test(lower)) subOrderType = 'loss_stop_trace';

  const tpMatch = lower.match(/tp\s*(\d+(?:\.\d+)?)\s*x/i);
  const slMatch = lower.match(/sl\s*-?(\d+(?:\.\d+)?)\s*%/i);
  // Smart mix: TP + SL + mint. Amount optional (defaults to full holding / %).
  const isSmartMix = Boolean(tpMatch && slMatch && tokenAddress);

  if (isSmartMix) {
    const tpMult = Number(tpMatch![1]);
    const slPct = Number(slMatch![1]);
    const unit = amountMatch?.[2]?.toLowerCase();
    return {
      chain,
      action: 'create',
      orderType: 'smart_trade',
      subOrderType: 'mix_trade',
      tokenAddress,
      slippageBps,
      amountRaw:
        amountMatch && unit
          ? toSmallestUnit(amountMatch[1], unit, chain) ?? undefined
          : undefined,
      amountUnit: unit,
      amountPercent: percentMatch && !lower.includes('slippage') ? Number(percentMatch[1]) : undefined,
      conditionOrders: [
        {
          sub_order_type: 'take_profit',
          price_ratio: String(tpMult),
        },
        {
          sub_order_type: 'stop_loss',
          price_ratio: String(-slPct / 100),
        },
      ],
    };
  }

  if (!checkPrice && (subOrderType === 'buy_low' || subOrderType === 'buy_high')) return null;

  const unit = amountMatch?.[2]?.toLowerCase();
  return {
    chain,
    action: 'create',
    orderType: 'limit_order',
    subOrderType,
    tokenAddress,
    checkPrice,
    amountRaw:
      amountMatch && unit ? toSmallestUnit(amountMatch[1], unit, chain) ?? undefined : undefined,
    amountUnit: unit,
    amountPercent: percentMatch && !lower.includes('slippage') ? Number(percentMatch[1]) : undefined,
    slippageBps,
  };
}

export function parseCopyIntent(text: string, chainHint?: string): ParsedCopyIntent | null {
  const lower = text.toLowerCase();
  if (!/\b(copy|mirror|follow)\b/.test(lower)) return null;

  const wallet =
    text.match(/\b(0x[a-fA-F0-9]{40})\b/)?.[1] ??
    text.match(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/)?.[1];
  if (!wallet) return null;

  const chain = detectChain(lower, chainHint);
  const maxMatch = lower.match(/(\d+(?:\.\d+)?)\s*(sol|eth|bnb)\b/i);
  const maxBuyNative = maxMatch ? maxMatch[1] : undefined;
  const defaultCap = chain === 'robinhood' ? '0.01' : '0.2';

  return {
    chain,
    targetWallet: wallet,
    maxBuyNative,
    rules: {
      sizing: maxBuyNative ? 'fixed_cap' : 'mirror_up_to_cap',
      maxBuyNative: maxBuyNative ?? defaultCap,
      sellBehavior: 'follow_target',
      lightningMode: false,
    },
  };
}

export function parseWithdrawIntent(text: string, chainHint?: string): ParsedWithdrawIntent | null {
  const lower = text.toLowerCase();
  if (!/\b(withdraw|send out|cash out|send)\b/.test(lower)) return null;

  const chainRaw = detectChain(lower, chainHint);
  const chain = chainRaw === 'solana' ? 'sol' : chainRaw;

  // Prefer "0.1 SOL" / "1 usdc"; also allow bare amount before "to".
  const amountMatch =
    lower.match(/(\d+(?:\.\d+)?)\s*(sol|eth|bnb|usdc|usdt|usdg|weth)\b/i) ??
    lower.match(/\b(?:withdraw|send(?:\s+out)?|cash\s+out)\s+(\d+(?:\.\d+)?)\b/i);

  const amount = amountMatch?.[1] ?? null;
  const tokenFromPhrase = amountMatch?.[2]?.toLowerCase();

  const dest =
    text.match(/\bto\s+(0x[a-fA-F0-9]{40})\b/i)?.[1] ??
    text.match(/\bto\s+([1-9A-HJ-NP-Za-km-z]{32,44})\b/i)?.[1] ??
    text.match(/\b(0x[a-fA-F0-9]{40})\b/)?.[1] ??
    text.match(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/)?.[1];

  if (!amount || !dest) return null;

  const token =
    tokenFromPhrase ??
    (chain === 'bsc' ? 'bnb' : chain === 'eth' || chain === 'robinhood' ? 'eth' : 'sol');

  return {
    chain,
    token,
    amount,
    destination: dest,
  };
}

export function buildStrategyBody(
  intent: ParsedStrategyIntent,
  walletAddress: string,
): Record<string, unknown> | null {
  if (intent.action === 'cancel') return null;

  const currencies = GMGN_CHAIN_CURRENCIES[intent.chain];
  if (!currencies || !intent.tokenAddress) return null;

  const native = currencies.native;
  const body: Record<string, unknown> = {
    chain: intent.chain,
    from_address: walletAddress,
    base_token: intent.tokenAddress,
    quote_token: native,
    order_type: intent.orderType,
    sub_order_type: intent.subOrderType,
    slippage: Math.min(100, Math.round(intent.slippageBps / 100) || 1),
  };

  if (intent.checkPrice) body.check_price = intent.checkPrice;
  if (intent.amountRaw) body.amount_in = intent.amountRaw;
  if (intent.amountPercent != null) body.amount_in_percent = String(intent.amountPercent);
  if (intent.conditionOrders?.length) body.condition_orders = intent.conditionOrders;

  if (intent.chain === 'sol') {
    body.priority_fee = '0.002';
    body.tip_fee = '0.002';
    body.is_anti_mev = true;
  } else if (intent.chain === 'bsc') {
    body.gas_price = '3';
    body.is_anti_mev = true;
  } else if (intent.chain === 'base') {
    body.is_anti_mev = false;
  } else {
    body.is_anti_mev = true;
  }

  if (intent.orderType === 'smart_trade') {
    body.sell_param = { slippage: body.slippage, is_anti_mev: body.is_anti_mev };
  }

  return body;
}

export function buildSwapPair(
  intent: ParsedSwapIntent,
  walletAddress: string,
): {
  fromAddress: string;
  inputToken: string;
  outputToken: string;
  inputAmount: string;
  percent?: number;
} | null {
  const currencies = GMGN_CHAIN_CURRENCIES[intent.chain];
  if (!currencies) return null;

  const native = currencies.native;
  const usdc = currencies.usdc;
  const token = intent.tokenAddress;
  if (!token && intent.amountKind !== 'percent') return null;

  if (intent.side === 'buy') {
    const payToken = intent.amountKind === 'native' ? native : usdc ?? native;
    if (!token) return null;
    return {
      fromAddress: walletAddress,
      inputToken: payToken,
      outputToken: token,
      inputAmount: intent.amountRaw,
    };
  }

  if (intent.amountKind === 'percent') {
    if (!token) return null;
    return {
      fromAddress: walletAddress,
      inputToken: token,
      outputToken: native,
      inputAmount: '0',
      percent: Number(intent.amountRaw),
    };
  }

  return {
    fromAddress: walletAddress,
    inputToken: token ?? native,
    outputToken: native,
    inputAmount: intent.amountRaw,
  };
}
