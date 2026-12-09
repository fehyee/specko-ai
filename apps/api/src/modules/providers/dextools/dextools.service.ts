import { Injectable, Logger } from '@nestjs/common';

export type DexToolsAudit = {
  isOpenSource?: string;
  isHoneypot?: string;
  isMintable?: string;
  isProxy?: string;
  isBlacklisted?: string;
  isContractRenounced?: string;
  isPotentiallyScam?: string;
  buyTaxMax?: number;
  sellTaxMax?: number;
};

export type DexToolsTokenSnapshot = {
  provider: 'dextools';
  chainSlug: string;
  address: string;
  name?: string;
  symbol?: string;
  logo?: string;
  decimals?: number;
  holders?: number;
  totalSupply?: number;
  circulatingSupply?: number;
  priceUsd?: number;
  change24h?: number;
  marketCap?: number;
  liquidityUsd?: number;
  dextScore?: number;
  bestPoolAddress?: string;
  audit?: DexToolsAudit;
  raw: unknown;
};

/** SIC chainId → DexTools chain slug */
const CHAIN_SLUG: Record<string, string> = {
  eth: 'ether',
  ethereum: 'ether',
  ether: 'ether',
  bsc: 'bsc',
  polygon: 'polygon',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  base: 'base',
  avalanche: 'avalanche',
  fantom: 'fantom',
  cronos: 'cronos',
  solana: 'solana',
  sol: 'solana',
  robinhood: 'robinhood',
};

@Injectable()
export class DexToolsService {
  private readonly logger = new Logger(DexToolsService.name);
  /** Skip a key until this epoch ms (rate / auth / quota). */
  private readonly exhaustedUntil = new Map<string, number>();
  private roundRobin = 0;

  private allKeys() {
    const fromPrimary = (process.env.DEXTOOLS_API_KEY ?? '')
      .split(/[,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    const bundled = (process.env.DEXTOOLS_API_KEYS ?? '')
      .split(/[,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    return [...new Set([...fromPrimary, ...bundled])];
  }

  private liveKeys() {
    const now = Date.now();
    return this.allKeys().filter((key) => now >= (this.exhaustedUntil.get(key) ?? 0));
  }

  private markExhausted(key: string, ms: number) {
    this.exhaustedUntil.set(key, Date.now() + ms);
  }

  private get plan() {
    return process.env.DEXTOOLS_PLAN?.trim() || 'trial';
  }

  private get baseUrl() {
    return `https://public-api.dextools.io/${this.plan}/v2`;
  }

  isConfigured() {
    return this.allKeys().length > 0;
  }

  toSlug(chainId: string) {
    return CHAIN_SLUG[chainId] ?? chainId;
  }

  /**
   * Token + price (+ best-pool liquidity when available).
   * Sequential calls to respect trial rate limits.
   */
  async getTokenSnapshot(chainId: string, address: string): Promise<DexToolsTokenSnapshot> {
    if (!this.isConfigured()) {
      throw new Error('DEXTOOLS_API_KEY missing');
    }

    const chainSlug = this.toSlug(chainId);
    const tokenPath = `/token/${chainSlug}/${address}`;
    const tokenJson = await this.get<{
      data?: {
        address?: string;
        name?: string;
        symbol?: string;
        logo?: string;
        decimals?: number;
        holders?: number | null;
        totalSupply?: number;
        circulatingSupply?: number;
        bestPool?: string;
        audit?: Record<string, unknown>;
      };
    }>(tokenPath);

    const token = tokenJson.data ?? {};
    let priceUsd: number | undefined;
    let change24h: number | undefined;

    try {
      const priceJson = await this.get<{
        data?: {
          price?: number;
          variation24h?: number;
        };
      }>(`/token/${chainSlug}/${address}/price`);
      priceUsd = priceJson.data?.price;
      change24h = priceJson.data?.variation24h;
    } catch (error) {
      this.logger.warn(
        `DexTools price failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }

    let liquidityUsd: number | undefined;
    let dextScore: number | undefined;
    const bestPoolAddress = token.bestPool;

    if (bestPoolAddress) {
      try {
        const poolJson = await this.get<{
          data?: {
            liquidityUsd?: number;
            dextScore?: number;
            variation24h?: number;
          };
        }>(`/pool/${chainSlug}/${bestPoolAddress}`);
        liquidityUsd = poolJson.data?.liquidityUsd;
        dextScore = poolJson.data?.dextScore;
        if (change24h == null && poolJson.data?.variation24h != null) {
          change24h = poolJson.data.variation24h;
        }
      } catch (error) {
        this.logger.warn(
          `DexTools pool failed: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }

    const supply = token.circulatingSupply ?? token.totalSupply;
    const marketCap =
      priceUsd != null && supply != null && Number.isFinite(priceUsd) && Number.isFinite(supply)
        ? priceUsd * supply
        : undefined;

    const auditRaw = token.audit ?? {};
    const buyTax = auditRaw.buyTax as { max?: number } | undefined;
    const sellTax = auditRaw.sellTax as { max?: number } | undefined;

    return {
      provider: 'dextools',
      chainSlug,
      address: (token.address ?? address).toLowerCase(),
      name: token.name,
      symbol: token.symbol,
      logo: token.logo,
      decimals: token.decimals,
      holders: typeof token.holders === 'number' ? token.holders : undefined,
      totalSupply: token.totalSupply,
      circulatingSupply: token.circulatingSupply,
      priceUsd,
      change24h,
      marketCap,
      liquidityUsd,
      dextScore,
      bestPoolAddress,
      audit: {
        isOpenSource: auditRaw.isOpenSource as string | undefined,
        isHoneypot: auditRaw.isHoneypot as string | undefined,
        isMintable: auditRaw.isMintable as string | undefined,
        isProxy: auditRaw.isProxy as string | undefined,
        isBlacklisted: auditRaw.isBlacklisted as string | undefined,
        isContractRenounced: auditRaw.isContractRenounced as string | undefined,
        isPotentiallyScam: auditRaw.isPotentiallyScam as string | undefined,
        buyTaxMax: buyTax?.max,
        sellTaxMax: sellTax?.max,
      },
      raw: { token: tokenJson, priceUsd, liquidityUsd },
    };
  }

  /**
   * 24h gainers / losers ranking for a chain slug (e.g. ether, solana).
   * @see /ranking/{chain}/gainers|losers
   */
  async getRanking(
    chainId: string,
    side: 'gainers' | 'losers',
  ): Promise<{
    provider: 'dextools';
    chainSlug: string;
    side: 'gainers' | 'losers';
    items: Array<{
      rank: number;
      address: string;
      symbol?: string;
      name?: string;
      priceUsd?: number;
      change24h?: number;
      exchange?: string;
      poolAddress?: string;
    }>;
  }> {
    if (!this.isConfigured()) {
      throw new Error('DEXTOOLS_API_KEY missing');
    }

    const chainSlug = this.toSlug(chainId);
    const json = await this.get<{
      data?: Array<{
        rank?: number;
        price?: number;
        variation24h?: number;
        address?: string;
        mainToken?: { name?: string; symbol?: string; address?: string };
        exchange?: { name?: string };
      }>;
    }>(`/ranking/${chainSlug}/${side}`);

    const items = (json.data ?? [])
      .map((row, index) => {
        const tokenAddress = (row.mainToken?.address ?? '').trim();
        // EVM is case-insensitive; Solana base58 must keep original casing
        const address = tokenAddress.startsWith('0x')
          ? tokenAddress.toLowerCase()
          : tokenAddress;
        return {
          rank: row.rank ?? index + 1,
          address,
          symbol: row.mainToken?.symbol,
          name: row.mainToken?.name,
          priceUsd: typeof row.price === 'number' ? row.price : undefined,
          change24h: typeof row.variation24h === 'number' ? row.variation24h : undefined,
          exchange: row.exchange?.name,
          poolAddress: row.address,
        };
      })
      .filter((row) => Boolean(row.address));

    return { provider: 'dextools', chainSlug, side, items };
  }

  private async get<T>(path: string): Promise<T> {
    const keys = this.liveKeys();
    if (!keys.length) {
      throw new Error('DEXTOOLS_API_KEY missing');
    }

    let lastError: Error | null = null;
    const start = this.roundRobin % keys.length;
    this.roundRobin += 1;

    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[(start + i) % keys.length]!;
      try {
        const response = await fetch(`${this.baseUrl}${path}`, {
          headers: {
            'X-API-KEY': key,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(10_000),
        });

        if (response.ok) {
          return (await response.json()) as T;
        }

        const body = await response.text();
        this.logger.warn(`DexTools ${path} → ${response.status} ${body.slice(0, 200)}`);

        if (response.status === 429) {
          this.markExhausted(key, 60_000);
          lastError = new Error(`DexTools request failed (${response.status})`);
          continue;
        }
        if (response.status === 401 || response.status === 403) {
          this.markExhausted(key, 6 * 60 * 60_000);
          lastError = new Error(`DexTools request failed (${response.status})`);
          continue;
        }
        throw new Error(`DexTools request failed (${response.status})`);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (/failed \(429\)|failed \(401\)|failed \(403\)/.test(lastError.message)) {
          continue;
        }
        throw lastError;
      }
    }

    throw lastError ?? new Error('DexTools request failed');
  }
}
