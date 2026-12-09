import { Injectable, Logger } from '@nestjs/common';

export type LunarCrushTopic = {
  topic: string;
  title?: string;
  symbol?: string;
  galaxyScore?: number;
  altRank?: number;
  socialVolume?: number;
  socialDominance?: number;
  interactions?: number;
  contributors?: number;
  posts?: number;
  sentiment?: number;
  marketCap?: number;
  price?: number;
  percentChange24h?: number;
  trend?: string;
  categories: string[];
  raw?: unknown;
};

export type LunarCrushCoin = {
  id?: number;
  symbol: string;
  name: string;
  topic: string;
  galaxyScore?: number;
  altRank?: number;
  socialVolume?: number;
  socialDominance?: number;
  interactions?: number;
  sentiment?: number;
  marketCap?: number;
  price?: number;
  percentChange24h?: number;
  categories: string[];
  chains: Array<{ network: string; address?: string }>;
};

export type LunarCrushSeriesPoint = {
  time: number;
  sentiment?: number;
  price?: number;
  galaxyScore?: number;
  socialDominance?: number;
  interactions?: number;
  posts?: number;
};

export type LunarCrushPost = {
  id: string;
  network: string;
  title: string;
  url: string;
  createdAt?: number;
  sentiment?: number;
  creator?: string;
  creatorDisplay?: string;
  interactions?: number;
};

@Injectable()
export class LunarCrushService {
  private readonly logger = new Logger(LunarCrushService.name);
  private readonly baseUrl = 'https://lunarcrush.com/api4/public';
  private readonly exhaustedUntil = new Map<string, number>();
  private roundRobin = 0;

  private allKeys() {
    const fromPrimary = (process.env.LUNARCRUSH_API_KEY ?? '')
      .split(/[,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    const bundled = (process.env.LUNARCRUSH_API_KEYS ?? '')
      .split(/[,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    return [...new Set([...fromPrimary, ...bundled])];
  }

  private liveKeys() {
    const now = Date.now();
    return this.allKeys().filter((key) => now >= (this.exhaustedUntil.get(key) ?? 0));
  }

  isConfigured() {
    return this.allKeys().length > 0;
  }

  topicSlug(topic: string) {
    return topic
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9#$ ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async getTopic(topic: string): Promise<{
    provider: 'lunarcrush';
    normalized: LunarCrushTopic;
  }> {
    const slug = this.topicSlug(topic);
    if (!slug) throw new Error('topic required');
    const raw = await this.request<Record<string, unknown>>(`/topic/${encodeURIComponent(slug)}/v1`);
    const data = asRecord(raw?.data) ?? raw;
    const config = asRecord(raw?.config);
    return {
      provider: 'lunarcrush',
      normalized: this.normalizeTopic(slug, data, config, raw),
    };
  }

  async listCoins(input: { limit?: number; sort?: string; filter?: string } = {}): Promise<{
    provider: 'lunarcrush';
    items: LunarCrushCoin[];
  }> {
    const params = new URLSearchParams();
    params.set('limit', String(Math.min(Math.max(input.limit ?? 80, 1), 200)));
    params.set('sort', input.sort || 'galaxy_score');
    params.set('desc', 'true');
    if (input.filter?.trim()) params.set('filter', input.filter.trim());

    const raw = await this.request<Record<string, unknown>>(`/coins/list/v2?${params}`);
    const rows = extractArray(raw?.data ?? raw);
    return {
      provider: 'lunarcrush',
      items: rows.map((row) => this.normalizeCoin(row)).filter((row) => Boolean(row.symbol)),
    };
  }

  async getTopicTimeSeries(
    topic: string,
    input: { interval?: string } = {},
  ): Promise<{ provider: 'lunarcrush'; points: LunarCrushSeriesPoint[] }> {
    const slug = this.topicSlug(topic);
    if (!slug) throw new Error('topic required');
    const params = new URLSearchParams();
    params.set('interval', input.interval || '1w');
    const raw = await this.request<Record<string, unknown>>(
      `/topic/${encodeURIComponent(slug)}/time-series/v2?${params}`,
    );
    const rows = extractArray(raw?.data ?? raw);
    return {
      provider: 'lunarcrush',
      points: rows
        .map((row) => this.normalizePoint(row))
        .filter((point): point is LunarCrushSeriesPoint => point != null),
    };
  }

  async getTopicPosts(topic: string): Promise<{
    provider: 'lunarcrush';
    items: LunarCrushPost[];
  }> {
    const slug = this.topicSlug(topic);
    if (!slug) throw new Error('topic required');
    const raw = await this.request<Record<string, unknown>>(
      `/topic/${encodeURIComponent(slug)}/posts/v1`,
    );
    const rows = extractArray(raw?.data ?? raw);
    return {
      provider: 'lunarcrush',
      items: rows
        .map((row) => this.normalizePost(row))
        .filter((post): post is LunarCrushPost => post != null)
        .slice(0, 12),
    };
  }

  private markKeyExhausted(apiKey: string, ms: number) {
    this.exhaustedUntil.set(apiKey, Date.now() + ms);
    const idx = this.allKeys().indexOf(apiKey) + 1;
    this.logger.warn(
      `Social intel key ${idx}/${this.allKeys().length} skipped until ${new Date(Date.now() + ms).toISOString()} — rotating`,
    );
  }

  private rotateReason(status: number, message: string) {
    if (status === 401 || status === 403) return 'auth';
    if (status === 402) return 'credits';
    if (status === 429) return 'rate';
    if (/credits? (exhausted|exceeded)|quota (exceeded|exhausted)|rate limit|unauthorized|invalid (api )?key|payment required/i.test(message)) {
      return 'credits';
    }
    return null;
  }

  private async request<T>(path: string): Promise<T> {
    const live = this.liveKeys();
    if (!live.length) {
      throw new Error(this.allKeys().length ? 'Social intel unavailable' : 'LUNARCRUSH_API_KEY missing');
    }

    const start = this.roundRobin % live.length;
    this.roundRobin += 1;
    const ordered = [...live.slice(start), ...live.slice(0, start)];

    let lastError = 'Social intel failed';
    for (const apiKey of ordered) {
      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'Social intel failed';
        this.logger.warn('Social intel request error — trying next key');
        continue;
      }

      const raw = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (response.ok) return (raw ?? {}) as T;

      const message =
        (raw && typeof raw.error === 'string' && raw.error) ||
        `Social intel failed (${response.status})`;
      lastError = message;
      const reason = this.rotateReason(response.status, message);
      if (reason === 'auth' || reason === 'credits') {
        this.markKeyExhausted(apiKey, 6 * 60 * 60_000);
        continue;
      }
      if (reason === 'rate') {
        this.markKeyExhausted(apiKey, 30_000);
        continue;
      }
      this.logger.warn(message);
      throw new Error(message);
    }

    throw new Error(lastError);
  }

  private normalizeTopic(
    slug: string,
    data: Record<string, unknown> | null,
    config: Record<string, unknown> | null,
    raw: unknown,
  ): LunarCrushTopic {
    const title =
      str(data?.title ?? data?.name ?? data?.topic) ?? str(config?.name ?? config?.topic) ?? slug;
    return {
      topic: slug,
      title,
      symbol: str(data?.symbol ?? config?.symbol)?.toUpperCase(),
      galaxyScore: num(data?.galaxy_score ?? data?.galaxyScore ?? config?.galaxy_score),
      altRank: num(data?.alt_rank ?? data?.altRank ?? data?.topic_rank),
      socialVolume: num(
        data?.social_volume ?? data?.socialVolume ?? data?.num_posts ?? data?.posts_active,
      ),
      socialDominance: num(data?.social_dominance ?? data?.socialDominance),
      interactions: num(data?.interactions_24h ?? data?.interactions),
      contributors: num(data?.num_contributors ?? data?.contributors_active),
      posts: num(data?.num_posts ?? data?.posts_active),
      sentiment: num(data?.sentiment) ?? averageSentiment(data?.types_sentiment),
      marketCap: num(data?.market_cap ?? data?.marketCap),
      price: num(data?.price ?? config?.price),
      percentChange24h: num(data?.percent_change_24h ?? data?.percentChange24h),
      trend: str(data?.trend),
      categories: splitCategories(data?.categories),
      raw,
    };
  }

  private normalizeCoin(row: Record<string, unknown>): LunarCrushCoin {
    const name = str(row.name) || str(row.symbol) || 'TOKEN';
    const symbol = (str(row.symbol) || name).toUpperCase();
    const chains: LunarCrushCoin['chains'] = [];
    for (const chain of extractArray(row.blockchains)) {
      const network = str(chain.network) || str(chain.chain);
      if (!network) continue;
      chains.push({ network: network.toLowerCase(), address: str(chain.address) });
    }

    return {
      id: num(row.id),
      symbol,
      name,
      topic: topicFromCoin(row, name, symbol),
      galaxyScore: num(row.galaxy_score ?? row.galaxyScore),
      altRank: num(row.alt_rank ?? row.altRank),
      socialVolume: num(row.social_volume_24h ?? row.social_volume ?? row.posts_active),
      socialDominance: num(row.social_dominance ?? row.socialDominance),
      interactions: num(row.interactions_24h ?? row.interactions),
      sentiment: num(row.sentiment),
      marketCap: num(row.market_cap ?? row.marketCap),
      price: num(row.price),
      percentChange24h: num(row.percent_change_24h ?? row.percentChange24h),
      categories: splitCategories(row.categories),
      chains,
    };
  }

  private normalizePoint(row: Record<string, unknown>): LunarCrushSeriesPoint | null {
    const time = num(row.time);
    if (time == null) return null;
    return {
      time,
      sentiment: num(row.sentiment),
      price: num(row.close ?? row.price),
      galaxyScore: num(row.galaxy_score ?? row.galaxyScore),
      socialDominance: num(row.social_dominance ?? row.socialDominance),
      interactions: num(row.interactions),
      posts: num(row.posts_active ?? row.posts_created),
    };
  }

  private normalizePost(row: Record<string, unknown>): LunarCrushPost | null {
    const type = (str(row.post_type) || str(row.type) || '').toLowerCase();
    if (/(telegram|discord|tg\b)/.test(type)) return null;
    const title = str(row.post_title) || str(row.title);
    const url = str(row.post_link) || str(row.url);
    if (!title || !url) return null;
    const id = str(row.id) || url;
    return {
      id,
      network: networkLabel(type, url),
      title: title.slice(0, 280),
      url,
      createdAt: num(row.post_created ?? row.created),
      sentiment: num(row.post_sentiment ?? row.sentiment),
      creator: str(row.creator_name),
      creatorDisplay: str(row.creator_display_name),
      interactions: num(row.interactions_24h ?? row.interactions_total ?? row.interactions),
    };
  }
}

function averageSentiment(value: unknown): number | undefined {
  const obj = asRecord(value);
  if (!obj) return undefined;
  const vals = Object.values(obj)
    .map((item) => num(item))
    .filter((item): item is number => item != null);
  if (!vals.length) return undefined;
  return vals.reduce((sum, item) => sum + item, 0) / vals.length;
}

function topicFromCoin(row: Record<string, unknown>, name: string, symbol: string) {
  const topic = str(row.topic);
  if (topic && !/\s/.test(topic)) return topic.toLowerCase();
  if (topic) {
    const parts = topic.toLowerCase().split(/\s+/).filter(Boolean);
    const named = parts.find((part) => part === name.toLowerCase());
    if (named) return named;
    const longest = [...parts].sort((a, b) => b.length - a.length)[0];
    if (longest && longest.length >= 3) return longest;
  }
  return name.toLowerCase() || symbol.toLowerCase();
}

function networkLabel(type: string, url: string) {
  const hay = `${type} ${url}`.toLowerCase();
  if (/\b(tweet|twitter|x\.com|\/\/x\.)/.test(hay)) return 'X';
  if (/\breddit/.test(hay)) return 'Reddit';
  if (/\byoutube/.test(hay)) return 'YouTube';
  if (/\btiktok/.test(hay)) return 'TikTok';
  if (/\binstagram/.test(hay)) return 'Instagram';
  if (/\bnews/.test(hay)) return 'News';
  return 'Mention';
}

function splitCategories(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function extractArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
  }
  const obj = asRecord(value);
  if (!obj) return [];
  for (const key of ['data', 'items', 'posts', 'results']) {
    const nested = obj[key];
    if (Array.isArray(nested)) {
      return nested.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
  }
  return [];
}

function num(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function str(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}
