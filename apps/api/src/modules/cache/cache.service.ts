import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

type MemoryEntry = { expiresAt: number; value: string };

/**
 * Shared cache: Redis when REDIS_URL is set, otherwise process memory.
 * Safe no-op degradation if Redis is configured but unreachable.
 */
@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();
  private redisEnabled = false;

  async onModuleInit() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) {
      this.logger.log('Cache: in-memory (set REDIS_URL for Redis)');
      return;
    }

    try {
      this.redis = new Redis(url, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 5_000,
      });
      this.redis.on('error', (err) => {
        this.logger.warn(`Redis error: ${err.message}`);
      });
      await this.redis.connect();
      await this.redis.ping();
      this.redisEnabled = true;
      this.logger.log('Cache: Redis connected');
    } catch (error) {
      this.logger.warn(
        `Cache: Redis unavailable (${error instanceof Error ? error.message : 'unknown'}) — using memory`,
      );
      if (this.redis) {
        this.redis.disconnect();
        this.redis = null;
      }
      this.redisEnabled = false;
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
      this.redis = null;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.getRaw(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const raw = JSON.stringify(value);
    await this.setRaw(key, raw, ttlSeconds);
  }

  async getOrSet<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const hit = await this.getJson<T>(key);
    if (hit != null) return hit;
    const value = await loader();
    await this.setJson(key, value, ttlSeconds);
    return value;
  }

  async del(key: string): Promise<void> {
    this.memory.delete(key);
    if (this.redisEnabled && this.redis) {
      await this.redis.del(key).catch(() => undefined);
    }
  }

  private async getRaw(key: string): Promise<string | null> {
    if (this.redisEnabled && this.redis) {
      try {
        return await this.redis.get(key);
      } catch {
        /* fall through to memory */
      }
    }
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private async setRaw(key: string, value: string, ttlSeconds: number): Promise<void> {
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    this.memory.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
    if (this.redisEnabled && this.redis) {
      try {
        await this.redis.set(key, value, 'EX', ttl);
      } catch {
        /* memory already set */
      }
    }
  }
}

/** Canonical cache key helpers */
export const CacheKeys = {
  marketOverview: () => 'sic:market:overview',
  smartMoney: () => 'sic:market:smart-money',
  movers: (side: string, chain: string) => `sic:market:movers:${side}:${chain}`,
  resolve: (query: string) => `sic:resolve:v3:${query.trim().toLowerCase()}`,
  socialGainers: (chain: string) => `sic:social:gainers:v3:${chain || 'all'}`,
  socialResolve: (query: string) => `sic:social:resolve:v2:${query.trim().toLowerCase()}`,
  socialTopic: (topic: string) => `sic:social:topic:${topic}`,
  socialSeries: (topic: string) => `sic:social:series:${topic}`,
  socialPosts: (topic: string) => `sic:social:posts:${topic}`,
  socialSmIndex: () => 'sic:social:sm-index:v1',
};

export const CacheTtl = {
  marketOverview: 60,
  smartMoney: 90,
  movers: 60,
  resolve: 300,
  socialGainers: 60,
  socialResolve: 300,
  socialTopic: 60,
  socialSeries: 120,
  socialPosts: 120,
  socialSmIndex: 90,
} as const;
