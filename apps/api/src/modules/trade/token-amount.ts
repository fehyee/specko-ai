/** Known mints / placeholders → display meta for quote cards. */
const TOKEN_META: Record<string, { symbol: string; decimals: number }> = {
  // Solana
  So11111111111111111111111111111111111111112: { symbol: 'SOL', decimals: 9 },
  '11111111111111111111111111111111': { symbol: 'SOL', decimals: 9 },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: 'USDC', decimals: 6 },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: 'USDT', decimals: 6 },
  // EVM natives / common stables
  '0x0000000000000000000000000000000000000000': { symbol: 'ETH', decimals: 18 },
  '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee': { symbol: 'ETH', decimals: 18 },
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': { symbol: 'USDC', decimals: 6 },
  '0xdac17f958d2ee523a2206206994597c13d831ec7': { symbol: 'USDT', decimals: 6 },
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': { symbol: 'USDC', decimals: 6 },
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d': { symbol: 'USDC', decimals: 18 },
  // Robinhood Chain (4663)
  '0x5fc5360d0400a0fd4f2af552add042d716f1d168': { symbol: 'USDG', decimals: 6 },
  '0x0bd7d308f8e1639fab988df18a8011f41eacad73': { symbol: 'WETH', decimals: 18 },
  // Ethereum / BSC wraps
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': { symbol: 'WETH', decimals: 18 },
  '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c': { symbol: 'WBNB', decimals: 18 },
  '0x55d398326f99059ff775485246999027b3197955': { symbol: 'USDT', decimals: 18 },
};

export function resolveTokenMeta(
  token: string | undefined | null,
  chain?: string,
): { symbol: string; decimals: number } {
  const raw = (token ?? '').trim();
  if (!raw || raw.toLowerCase() === 'native') {
    const c = (chain ?? '').toLowerCase();
    if (c === 'sol' || c === 'solana') return { symbol: 'SOL', decimals: 9 };
    if (c === 'bsc') return { symbol: 'BNB', decimals: 18 };
    return { symbol: 'ETH', decimals: 18 };
  }

  const key = raw.startsWith('0x') ? raw.toLowerCase() : raw;
  const known = TOKEN_META[key] ?? TOKEN_META[raw];
  if (known) {
    if (
      known.symbol === 'ETH' &&
      (chain ?? '').toLowerCase() === 'bsc' &&
      raw.toLowerCase().startsWith('0x000000')
    ) {
      return { symbol: 'BNB', decimals: 18 };
    }
    return known;
  }

  // Unknown mint: prefer short address label; assume 6 decimals (common for SPL) on Solana,
  // 18 on EVM — display still clearer than raw integers.
  const c = (chain ?? '').toLowerCase();
  const decimals = c === 'sol' || c === 'solana' || !raw.startsWith('0x') ? 6 : 18;
  const symbol =
    raw.length > 10 ? `${raw.slice(0, 4)}…${raw.slice(-4)}` : raw;
  return { symbol, decimals };
}

/** Format atomic/raw amount for UI. Keeps enough precision without scientific noise. */
export function formatRawTokenAmount(
  rawAmount: string | number | null | undefined,
  token?: string | null,
  chain?: string,
  opts?: { maxFractionDigits?: number },
): string | null {
  if (rawAmount == null || rawAmount === '') return null;
  const raw = String(rawAmount).trim();
  if (!/^\d+$/.test(raw)) {
    // Already human / non-integer — pass through
    return raw;
  }

  const { symbol, decimals } = resolveTokenMeta(token, chain);
  const maxFrac = opts?.maxFractionDigits ?? Math.min(decimals, 6);

  let whole = raw;
  let frac = '';
  if (decimals === 0) {
    whole = raw.replace(/^0+(?=\d)/, '') || '0';
  } else if (raw.length <= decimals) {
    whole = '0';
    frac = raw.padStart(decimals, '0');
  } else {
    whole = raw.slice(0, -decimals).replace(/^0+(?=\d)/, '') || '0';
    frac = raw.slice(-decimals);
  }

  if (frac) {
    frac = frac.replace(/0+$/, '');
    if (frac.length > maxFrac) {
      // Truncate (not round) for quote previews — avoids implying more precision than router.
      frac = frac.slice(0, maxFrac).replace(/0+$/, '');
    }
  }

  const amount = frac ? `${whole}.${frac}` : whole;
  return `${amount} ${symbol}`;
}
