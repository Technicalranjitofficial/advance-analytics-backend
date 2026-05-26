import { Injectable, Logger } from '@nestjs/common';
import { KafkaProducer } from '../kafka/kafka.producer';
import { SitesService } from '../sites/sites.service';
import { RedisService } from '../redis/redis.service';
import { CollectEventDto } from './dto/collect-event.dto';
import { createHash } from 'crypto';
import * as UAParser from 'ua-parser-js';

@Injectable()
export class CollectorService {
  private readonly logger = new Logger(CollectorService.name);

  constructor(
    private readonly kafka: KafkaProducer,
    private readonly sites: SitesService,
    private readonly redis: RedisService,
  ) {}

  async collect(dto: CollectEventDto, req: any): Promise<boolean> {
    // Validate API key (Redis cache → ClickHouse fallback)
    const valid = await this.sites.validateApiKey(dto.site_id);
    if (!valid) return false;

    const ip = this.extractIp(req);
    const ua = req.headers['user-agent'] || '';
    const cfCountry = req.headers['cf-ipcountry'] || '';

    // Parse User-Agent
    const parser = new UAParser.UAParser(ua);
    const result = parser.getResult();

    const browser = result.browser.name || 'Unknown';
    const os = result.os.name || 'Unknown';
    const deviceType = result.device.type || 'desktop';

    // Visitor ID: prefer client-provided (localStorage UUID — accurate per browser)
    // fallback to hash(ip + ua + site_id) for privacy-safe server-side ID
    const visitorId = dto.visitor_id ||
      createHash('sha256')
        .update(`${ip}:${ua}:${dto.site_id}`)
        .digest('hex')
        .slice(0, 16);

    const event = {
      site_id: dto.site_id,
      session_id: dto.session_id,
      visitor_id: visitorId,
      event: dto.event,
      url: dto.url || '',
      path: dto.path || '/',
      referrer: dto.referrer || '',
      browser,
      os,
      device: deviceType,
      country: cfCountry || '',
      region: '',
      city: '',
      screen_w: dto.screen_w || 0,
      screen_h: dto.screen_h || 0,
      utm_source: dto.utm_source || '',
      utm_medium: dto.utm_medium || '',
      utm_campaign: dto.utm_campaign || '',
      props: dto.props || {},
      lcp: dto.lcp ?? null,
      fid: dto.fid ?? null,
      cls: dto.cls ?? null,
      ttfb: dto.ttfb ?? null,
      timestamp: new Date(dto.timestamp || Date.now()).toISOString(),
    };

    // Track in Redis for realtime
    await this.redis.trackVisitor(dto.site_id, visitorId);
    if (dto.event === 'pageview') {
      await this.redis.trackRecentPage(dto.site_id, dto.path || '/');
    }

    // Publish to Kafka → consumed by KafkaConsumer → ClickHouse
    await this.kafka.sendEvent(event);

    return true;
  }

  private extractIp(req: any): string {
    return (
      req.headers['cf-connecting-ip'] ||
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      '0.0.0.0'
    );
  }
}
