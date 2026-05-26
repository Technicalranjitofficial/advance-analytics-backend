import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit {
  private readonly logger = new Logger(RedisService.name);
  private redis: Redis;

  onModuleInit() {
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6380', {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
    this.redis.on('error', (err) => this.logger.error('Redis error:', err.message));
    this.logger.log('Redis client initialized');
  }

  // ── Query cache ───────────────────────────────────────────────────

  async getCache<T>(key: string): Promise<T | null> {
    const val = await this.redis.get(key);
    if (!val) return null;
    return JSON.parse(val);
  }

  async setCache(key: string, value: unknown, ttlSeconds = 300) {
    await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async delCache(pattern: string) {
    const keys = await this.redis.keys(pattern);
    if (keys.length) await this.redis.del(...keys);
  }

  // ── Site API key cache ────────────────────────────────────────────

  async getSiteByCacheKey(apiKey: string): Promise<string | null> {
    return this.redis.get(`site:apikey:${apiKey}`);
  }

  async cacheSite(apiKey: string, siteJson: string, ttl = 3600) {
    await this.redis.set(`site:apikey:${apiKey}`, siteJson, 'EX', ttl);
  }

  async invalidateSiteCache(apiKey: string) {
    await this.redis.del(`site:apikey:${apiKey}`);
  }

  // ── Realtime active visitors ──────────────────────────────────────

  async trackVisitor(siteId: string, visitorId: string) {
    const key = `realtime:${siteId}:visitors`;
    const now = Date.now();
    await this.redis.zadd(key, now, visitorId);
    // Remove visitors inactive for more than 5 minutes
    await this.redis.zremrangebyscore(key, '-inf', now - 5 * 60 * 1000);
    await this.redis.expire(key, 600);
  }

  async getActiveVisitorCount(siteId: string): Promise<number> {
    const key = `realtime:${siteId}:visitors`;
    const cutoff = Date.now() - 5 * 60 * 1000;
    await this.redis.zremrangebyscore(key, '-inf', cutoff);
    return this.redis.zcard(key);
  }

  async trackRecentPage(siteId: string, path: string) {
    const key = `realtime:${siteId}:pages`;
    await this.redis.lpush(key, `${Date.now()}:${path}`);
    await this.redis.ltrim(key, 0, 19); // keep last 20
    await this.redis.expire(key, 600);
  }

  async getRecentPages(siteId: string): Promise<string[]> {
    return this.redis.lrange(`realtime:${siteId}:pages`, 0, 9);
  }

  // ── All site IDs (for realtime polling) ──────────────────────────

  async getAllSiteIds(): Promise<string[]> {
    const keys = await this.redis.keys('realtime:*:visitors');
    return keys.map((k) => k.split(':')[1]);
  }
}
