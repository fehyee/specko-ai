import { NextResponse } from 'next/server';

const DEX_CHAIN_NAME: Record<string, string> = {
  ethereum: 'Ethereum',
  bsc: 'BNB Chain',
  polygon: 'Polygon',
  arbitrum: 'Arbitrum',
  optimism: 'Optimism',
  base: 'Base',
  avalanche: 'Avalanche',
  solana: 'Solana',
  robinhood: 'Robinhood',
};

type DexPair = {
  chainId?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  marketCap?: number;
  baseToken?: { address?: string; symbol?: string; name?: string };
};

/**
 * Server-side DexScreener lookup so the Ask/Investigate picker can show real
 * token hits (e.g. Token · Robinhood) even when the Railway resolve API is stale.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ address: string }> },
) {
  const { address: raw } = await ctx.params;
  const address = (raw ?? '').trim();
  if (!/^0x[a-fA-F0-9]{40}$/i.test(address)) {
    return NextResponse.json(
      { success: false, error: 'Invalid EVM address' },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${address}`,
      { signal: AbortSignal.timeout(8000), next: { revalidate: 60 } },
    );
    if (!response.ok) {
      return NextResponse.json({ success: true, data: [] });
    }
    const json = (await response.json()) as { pairs?: DexPair[] | null };
    const pairs = json.pairs ?? [];
    const byChain = new Map<
      string,
      {
        type: 'token';
        chain: string;
        chainId: string;
        address: string;
        symbol?: string;
        name?: string;
        confidence: number;
        liquidityUsd?: number;
        volume24hUsd?: number;
        marketCapUsd?: number;
        source: string;
        reason: string;
        liq: number;
      }
    >();

    for (const pair of pairs) {
      const chainId = pair.chainId;
      const tokenAddr = pair.baseToken?.address;
      if (!chainId || !tokenAddr) continue;
      if (tokenAddr.toLowerCase() !== address.toLowerCase()) continue;
      const liq = pair.liquidity?.usd ?? 0;
      const prev = byChain.get(chainId);
      if (prev && prev.liq >= liq) continue;
      const chain = DEX_CHAIN_NAME[chainId] || chainId;
      const symbol = pair.baseToken?.symbol;
      const name = pair.baseToken?.name;
      byChain.set(chainId, {
        type: 'token',
        chain,
        chainId,
        address,
        symbol,
        name,
        confidence: 0.9,
        liquidityUsd: pair.liquidity?.usd,
        volume24hUsd: pair.volume?.h24,
        marketCapUsd: pair.marketCap,
        source: 'dexscreener',
        reason: `Token ${symbol || name || 'contract'} on ${chain}`,
        liq,
      });
    }

    const data = [...byChain.values()].map(({ liq: _liq, ...rest }) => rest);
    return NextResponse.json({ success: true, data });
  } catch {
    return NextResponse.json({ success: true, data: [] });
  }
}
