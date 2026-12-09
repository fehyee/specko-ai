/** Trade UI token visuals — DEX-style icons + amount parsing. */

const NATIVE_SOL = 'So11111111111111111111111111111111111111112';
const USDC_SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT_SOL = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const USDC_ETH = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const USDT_ETH = '0xdac17f958d2ee523a2206206994597c13d831ec7';
const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const USDC_BSC = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';
const USDT_BSC = '0x55d398326f99059ff775485246999027b3197955';
const USDG_RH = '0x5fc5360d0400a0fd4f2af552add042d716f1d168';
const WETH_ETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2';
const WETH_RH = '0x0bd7d308f8e1639fab988df18a8011f41eacad73';
const WBNB = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';

const KNOWN_ICONS: Record<string, string> = {
  SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  [NATIVE_SOL]: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDC_SOL.toLowerCase()]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDC_SOL]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDC_ETH]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDC_BASE]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDC_BSC]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  [USDT_SOL]: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  [USDT_ETH]: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  [USDT_BSC]: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  USDG: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  [USDG_RH]: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  ETH: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  WETH: 'https://assets.coingecko.com/coins/images/2518/small/weth.png',
  [WETH_ETH]: 'https://assets.coingecko.com/coins/images/2518/small/weth.png',
  [WETH_RH]: 'https://assets.coingecko.com/coins/images/2518/small/weth.png',
  BNB: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
  WBNB: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
  [WBNB]: 'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
};

const DEX_CHAIN: Record<string, string> = {
  sol: 'solana',
  solana: 'solana',
  eth: 'ethereum',
  ethereum: 'ethereum',
  base: 'base',
  bsc: 'bsc',
  robinhood: 'robinhood',
};

export function parseAmountLabel(display?: string | null): {
  amount: string;
  symbol: string;
} {
  const raw = (display ?? '').trim();
  if (!raw) return { amount: '—', symbol: '' };
  const m = raw.match(/^(-?\d+(?:\.\d+)?)\s+(.+)$/);
  if (m?.[1] && m[2]) return { amount: m[1], symbol: m[2].trim() };
  return { amount: raw, symbol: '' };
}

export function tokenSymbolFromAddress(
  address?: string | null,
  fallback?: string,
): string {
  const a = (address ?? '').trim();
  if (!a || a.toLowerCase() === 'native') return fallback || 'ETH';
  if (a === NATIVE_SOL || a === '11111111111111111111111111111111') return 'SOL';
  if (a === USDC_SOL) return 'USDC';
  if (a === USDT_SOL) return 'USDT';
  const lower = a.toLowerCase();
  if (lower === '0x0000000000000000000000000000000000000000') {
    return fallback || 'ETH';
  }
  if (lower === USDC_ETH || lower === USDC_BASE || lower === USDC_BSC) return 'USDC';
  if (lower === USDT_ETH || lower === USDT_BSC) return 'USDT';
  if (lower === USDG_RH) return 'USDG';
  if (lower === WETH_ETH || lower === WETH_RH) return 'WETH';
  if (lower === WBNB) return 'WBNB';
  if (fallback) return fallback;
  if (a.startsWith('0x') && a.length >= 10) return `${a.slice(2, 6)}…`.toUpperCase();
  return a.length > 8 ? `${a.slice(0, 4)}…` : a;
}

/** Prefer explicit logo, then CoinGecko majors, then DexScreener CDN. */
export function resolveTradeTokenIcon(opts: {
  address?: string | null;
  symbol?: string | null;
  chain?: string | null;
  logo?: string | null;
}): string | null {
  const logo = (opts.logo ?? '').trim();
  if (logo.startsWith('https://') || logo.startsWith('http://')) return logo;

  const symbol = (opts.symbol ?? '').trim().toUpperCase();
  const address = (opts.address ?? '').trim();
  const known =
    (symbol ? KNOWN_ICONS[symbol] : undefined) ||
    (address ? KNOWN_ICONS[address] : undefined) ||
    (address ? KNOWN_ICONS[address.toLowerCase()] : undefined);
  if (known) return known;

  const dexChain = DEX_CHAIN[(opts.chain ?? 'sol').toLowerCase()] ?? 'solana';
  if (address && address !== 'native') {
    if (address.startsWith('0x') || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
      return `https://dd.dexscreener.com/ds-data/tokens/${dexChain}/${address}.png`;
    }
  }
  return null;
}

export function mintFromTradeSymbol(symbol?: string | null, chain?: string | null): string | null {
  const s = (symbol ?? '').trim().toUpperCase();
  const c = (chain ?? 'sol').toLowerCase();
  if (!s) return null;
  if (s === 'SOL' || s === 'WSOL') return NATIVE_SOL;
  if (s === 'USDC') {
    if (c === 'bsc') return USDC_BSC;
    if (c === 'base') return USDC_BASE;
    if (c === 'eth' || c === 'ethereum') return USDC_ETH;
    return USDC_SOL;
  }
  if (s === 'USDT') {
    if (c === 'bsc') return USDT_BSC;
    if (c === 'eth' || c === 'ethereum') return USDT_ETH;
    return USDT_SOL;
  }
  if (s === 'USDG') return USDG_RH;
  return null;
}

export function isCashToken(mint?: string | null): boolean {
  const a = (mint ?? '').trim();
  if (!a) return false;
  const lower = a.toLowerCase();
  if (
    a === NATIVE_SOL ||
    a === '11111111111111111111111111111111' ||
    lower === 'native'
  ) {
    return true;
  }
  if (
    lower === '0x0000000000000000000000000000000000000000' ||
    lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ||
    lower === 'eth'
  ) {
    return true;
  }
  return (
    a === USDC_SOL ||
    a === USDT_SOL ||
    lower === USDC_ETH ||
    lower === USDT_ETH ||
    lower === USDC_BASE ||
    lower === USDC_BSC ||
    lower === USDT_BSC ||
    lower === USDG_RH
  );
}

export function formatTradeUsd(value: unknown): string | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n.toLocaleString(undefined, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n >= 100 ? 2 : 4,
  });
}

export function chainBadgeLabel(chain?: string | null) {
  const c = (chain ?? 'sol').toLowerCase();
  if (c === 'sol' || c === 'solana') return 'Solana';
  if (c === 'eth' || c === 'ethereum') return 'Ethereum';
  if (c === 'bsc') return 'BNB Chain';
  if (c === 'base') return 'Base';
  if (c === 'robinhood') return 'Robinhood';
  return c.toUpperCase();
}

/** Local logos in apps/web/public/chains (mirrored from API public assets). */
export function tradeChainLogoSrc(chain?: string | null): string | null {
  const c = (chain ?? '').toLowerCase();
  if (c === 'sol' || c === 'solana') return '/chains/sol.png';
  if (c === 'robinhood' || c === 'rh') return '/chains/rh.png';
  if (c === 'eth' || c === 'ethereum') return '/chains/eth.svg';
  if (c === 'bsc' || c === 'bnb') return '/chains/bsc.png';
  return null;
}
