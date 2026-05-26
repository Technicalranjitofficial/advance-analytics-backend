import { Injectable } from '@nestjs/common';
import { ClickHouseService } from '../clickhouse/clickhouse.service';
import { RedisService } from '../redis/redis.service';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class SitesService {
  constructor(
    private readonly clickhouse: ClickHouseService,
    private readonly redis: RedisService,
  ) {}

  async getAll() {
    return this.clickhouse.getAllSites();
  }

  async create(name: string, domain: string) {
    const site = {
      id: uuidv4(),
      name,
      domain: domain.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, ''),
      api_key: uuidv4().replace(/-/g, ''),
      created_at: new Date().toISOString(),
    };
    await this.clickhouse.insertSite(site);
    // Cache immediately
    await this.redis.cacheSite(site.api_key, JSON.stringify(site));
    return site;
  }

  async delete(id: string) {
    const sites = await this.clickhouse.getAllSites();
    const site = sites.find((s) => s.id === id);
    if (site) {
      await this.redis.invalidateSiteCache(site.api_key);
      await this.clickhouse.deleteSite(id);
    }
  }

  async validateApiKey(apiKey: string): Promise<boolean> {
    // Check Redis cache first
    const cached = await this.redis.getSiteByCacheKey(apiKey);
    if (cached) return true;

    // Fall back to ClickHouse
    const site = await this.clickhouse.getSiteByApiKey(apiKey);
    if (site) {
      await this.redis.cacheSite(apiKey, JSON.stringify(site));
      return true;
    }
    return false;
  }
}
