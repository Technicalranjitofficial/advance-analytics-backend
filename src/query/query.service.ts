import { Injectable } from '@nestjs/common';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { RedisService } from '../redis/redis.service';
import { createHash } from 'crypto';

@Injectable()
export class QueryService {
  constructor(
    private readonly clickhouse: ClickHouseService,
    private readonly redis: RedisService,
  ) {}

  private cacheKey(method: string, params: object) {
    const hash = createHash('md5').update(JSON.stringify(params)).digest('hex');
    return `query:${method}:${hash}`;
  }

  private async cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
    const cached = await this.redis.getCache<T>(key);
    if (cached) return cached;
    const result = await fn();
    await this.redis.setCache(key, result, ttl);
    return result;
  }

  private defaultRange(): { from: string; to: string } {
    const to = new Date().toISOString().split('T')[0];
    const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    return { from, to };
  }

  async getOverview(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('overview', { siteId, ...range });
    return this.cached(key, 300, async () => {
      const [metrics, bounceRate, series] = await Promise.all([
        this.clickhouse.queryOverview(siteId, range.from, range.to),
        this.clickhouse.queryBounceRate(siteId, range.from, range.to),
        this.clickhouse.queryDailySeries(siteId, range.from, range.to),
      ]);
      return { ...metrics, bounce_rate: bounceRate, series };
    });
  }

  async getTopPages(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('pages', { siteId, ...range });
    return this.cached(key, 300, () =>
      this.clickhouse.queryTopPages(siteId, range.from, range.to),
    );
  }

  async getSources(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('sources', { siteId, ...range });
    return this.cached(key, 300, async () => {
      const [referrers, campaigns] = await Promise.all([
        this.clickhouse.querySources(siteId, range.from, range.to),
        this.clickhouse.queryUtmCampaigns(siteId, range.from, range.to),
      ]);
      return { referrers, campaigns };
    });
  }

  async getDevices(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('devices', { siteId, ...range });
    return this.cached(key, 300, () =>
      this.clickhouse.queryDevices(siteId, range.from, range.to),
    );
  }

  async getCustomEvents(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('events', { siteId, ...range });
    return this.cached(key, 300, () =>
      this.clickhouse.queryCustomEvents(siteId, range.from, range.to),
    );
  }

  async getWebVitals(siteId: string, from?: string, to?: string) {
    const range = { from: from || this.defaultRange().from, to: to || this.defaultRange().to };
    const key = this.cacheKey('vitals', { siteId, ...range });
    return this.cached(key, 300, () =>
      this.clickhouse.queryWebVitals(siteId, range.from, range.to),
    );
  }

  async getRealtime(siteId: string) {
    const [active, recentPages] = await Promise.all([
      this.redis.getActiveVisitorCount(siteId),
      this.redis.getRecentPages(siteId),
    ]);
    return {
      active,
      recentPages: recentPages.map((p) => {
        const [ts, ...pathParts] = p.split(':');
        return { path: pathParts.join(':'), ts: Number(ts) };
      }),
    };
  }
}
