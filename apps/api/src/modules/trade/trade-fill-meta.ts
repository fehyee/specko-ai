import { DexToolsService } from '../providers/dextools/dextools.service';
import { resolveTokenMeta } from './token-amount';

export const PNL_SOL_MINT = 'So11111111111111111111111111111111111111112';
export const PNL_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const PNL_USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

/** Robinhood Chain Global Dollar (primary stable). */
export const PNL_USDG_MINT = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168';

const STABLE_MINTS = new Set([
  PNL_USDC_MINT.toLowerCase(),
  PNL_USDT_MINT.toLowerCase(),
  PNL_USDG_MINT.toLowerCase(),
]);

export function rawAmountToUi(raw: string | number | null | undefined, decimals: number): number {
  if (raw == null || raw === '') return 0;
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  if (decimals <= 0) return Number(s) || 0;
  if (s.length <= decimals) {
    return Number(`0.${s.padStart(decimals, '0')}`) || 0;
  }
  const whole = s.slice(0, -decimals);
  const frac = s.slice(-decimals);
  return Number(`${whole}.${frac}`) || 0;
}

export function isStableMint(mint: string): boolean {
  return STABLE_MINTS.has(mint.trim().toLowerCase());
}

export function isSolMint(mint: string): boolean {
  const m = mint.trim();
  return (
    m === PNL_SOL_MINT ||
    m === '11111111111111111111111111111111' ||
    m.toLowerCase() === 'native'
  );
}

export const PNL_EVM_NATIVE = '0x0000000000000000000000000000000000000000';

export function isEvmNative(mint: string): boolean {
  const m = mint.trim().toLowerCase();
  return (
    m === PNL_EVM_NATIVE ||
    m === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ||
    m === 'eth'
  );
}

export function isCashMint(mint: string): boolean {
  return isSolMint(mint) || isStableMint(mint) || isEvmNative(mint);
}

export async function estimateMintUsd(
  dextools: DexToolsService,
  chain: string,
  mint: string,
  uiAmount: number,
): Promise<number | null> {
  if (!(uiAmount > 0)) return 0;
  if (isStableMint(mint)) return uiAmount;
  if (!dextools.isConfigured()) return null;
  const dexChain = chain === 'sol' || chain === 'solana' ? 'solana' : chain;
  const priceMint = isSolMint(mint) ? PNL_SOL_MINT : mint;
  const trySnap = async (c: string, m: string) => {
    try {
      const snap = await dextools.getTokenSnapshot(c, m);
      if (snap.priceUsd == null || !Number.isFinite(snap.priceUsd)) return null;
      return snap.priceUsd * uiAmount;
    } catch {
      return null;
    }
  };
  const primary = await trySnap(dexChain, priceMint);
  if (primary != null) return primary;
  // Robinhood / thin EVM: fall back to Ethereum ETH mark for native gas token.
  if (isEvmNative(mint)) {
    return trySnap('ethereum', '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2');
  }
  return null;
}

/** Build feeBreakdown payload for a filled swap (persisted on ExecutionOrder). */
export async function buildSwapFillBreakdown(input: {
  dextools: DexToolsService;
  chain: string;
  inputMint: string;
  outputMint: string;
  inputAmountRaw: string;
  outputAmountRaw?: string | null;
}): Promise<{
  inputMint: string;
  outputMint: string;
  inputAmountRaw: string;
  outputAmountRaw?: string;
  inputUi: number;
  outputUi: number;
  costUsd: number | null;
  fillPriceUsd: number | null;
  side: 'buy' | 'sell' | 'swap';
}> {
  const inputMeta = resolveTokenMeta(input.inputMint, input.chain);
  const outputMeta = resolveTokenMeta(input.outputMint, input.chain);
  const inputUi = rawAmountToUi(input.inputAmountRaw, inputMeta.decimals);
  const outputUi = rawAmountToUi(input.outputAmountRaw, outputMeta.decimals);
  const costUsd = await estimateMintUsd(
    input.dextools,
    input.chain,
    input.inputMint,
    inputUi,
  );

  // Buying a non-cash token with cash (SOL/USDC)
  const buyingToken = isCashMint(input.inputMint) && !isCashMint(input.outputMint);
  // Selling a token for cash
  const sellingToken = !isCashMint(input.inputMint) && isCashMint(input.outputMint);

  let fillPriceUsd: number | null = null;
  if (buyingToken && costUsd != null && outputUi > 0) {
    fillPriceUsd = costUsd / outputUi;
  } else if (sellingToken && costUsd != null && inputUi > 0) {
    // costUsd here is value of tokens sold at mark; use proceeds if we can
    const proceeds = await estimateMintUsd(
      input.dextools,
      input.chain,
      input.outputMint,
      outputUi,
    );
    fillPriceUsd = (proceeds ?? costUsd) / inputUi;
  }

  return {
    inputMint: input.inputMint,
    outputMint: input.outputMint,
    inputAmountRaw: input.inputAmountRaw,
    outputAmountRaw: input.outputAmountRaw ? String(input.outputAmountRaw) : undefined,
    inputUi,
    outputUi,
    costUsd: costUsd != null ? Number(costUsd.toFixed(6)) : null,
    fillPriceUsd: fillPriceUsd != null ? Number(fillPriceUsd.toFixed(10)) : null,
    side: buyingToken ? 'buy' : sellingToken ? 'sell' : 'swap',
  };
}
