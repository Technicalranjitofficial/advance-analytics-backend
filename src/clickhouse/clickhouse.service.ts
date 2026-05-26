import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { createClient, ClickHouseClient } from '@clickhouse/client';

export interface AnalyticsEvent {
  site_id: string;
  session_id: string;
  visitor_id: string;
  event: string;
  url: string;
  path: string;
  referrer: string;
  browser: string;
  os: string;
  device: string;
  country: string;
  region: string;
  city: string;
  screen_w: number;
  screen_h: number;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  props: Record<string, string>;
  lcp: number | null;
  fid: number | null;
  cls: number | null;
  ttfb: number | null;
  timestamp: string; // ISO8601
}

export interface SiteRecord {
  id: string;
  name: string;
  domain: string;
  api_key: string;
  created_at: string;
}

@Injectable()
export class ClickHouseService implements OnModuleInit {
  private readonly logger = new Logger(ClickHouseService.name);
  private client: ClickHouseClient;

  async onModuleInit() {
    this.client = createClient({
      url: process.env.CLICKHOUSE_HOST || 'http://localhost:8123',
      username: process.env.CLICKHOUSE_USER || 'analytics',
      password: process.env.CLICKHOUSE_PASSWORD || 'analytics_secret',
      database: process.env.CLICKHOUSE_DB || 'analytics',
      clickhouse_settings: {
        async_insert: 1,
        wait_for_async_insert: 0,
      },
    });
    this.logger.log('ClickHouse client initialized');
  }

  // ── Events ────────────────────────────────────────────────────────

  async insertEvents(events: AnalyticsEvent[]) {
    if (!events.length) return;
    await this.client.insert({
      table: 'events',
      values: events.map(({ timestamp, ...e }) => ({
        ...e,
        date: timestamp,
        props: JSON.stringify(e.props || {}),
        lcp: e.lcp ?? null,
        fid: e.fid ?? null,
        cls: e.cls ?? null,
        ttfb: e.ttfb ?? null,
      })),
      format: 'JSONEachRow',
    });
  }

  async queryOverview(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          uniqExact(visitor_id)              AS visitors,
          countIf(event = 'pageview')        AS pageviews,
          uniqExact(session_id)              AS sessions
        FROM events
        WHERE site_id = {siteId:String}
          AND date BETWEEN {from:Date} AND {to:Date}
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    const rows = await result.json<any>();
    return rows[0] ?? { visitors: 0, pageviews: 0, sessions: 0 };
  }

  async queryBounceRate(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        WITH session_pv AS (
          SELECT session_id, countIf(event = 'pageview') AS pv
          FROM events
          WHERE site_id = {siteId:String} AND date BETWEEN {from:Date} AND {to:Date}
          GROUP BY session_id
        )
        SELECT round(countIf(pv = 1) / count() * 100, 1) AS bounce_rate
        FROM session_pv
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    const rows = await result.json<any>();
    return rows[0]?.bounce_rate ?? 0;
  }

  async queryDailySeries(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          toString(toDate(date))       AS day,
          uniqExact(visitor_id)        AS visitors,
          countIf(event = 'pageview')  AS pageviews
        FROM events
        WHERE site_id = {siteId:String}
          AND date BETWEEN {from:Date} AND {to:Date}
        GROUP BY day
        ORDER BY day ASC
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    return result.json<any>();
  }

  async queryTopPages(siteId: string, from: string, to: string, limit = 20) {
    const result = await this.client.query({
      query: `
        SELECT
          path,
          count()                AS views,
          uniqExact(visitor_id)  AS visitors
        FROM events
        WHERE site_id = {siteId:String}
          AND event = 'pageview'
          AND date BETWEEN {from:Date} AND {to:Date}
        GROUP BY path
        ORDER BY views DESC
        LIMIT {limit:UInt32}
      `,
      query_params: { siteId, from, to, limit },
      format: 'JSONEachRow',
    });
    return result.json<any>();
  }

  async querySources(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          multiIf(
            referrer = '',                                'Direct',
            referrer LIKE '%google%',                    'Google',
            referrer LIKE '%bing%',                      'Bing',
            referrer LIKE '%facebook%',                  'Facebook',
            referrer LIKE '%twitter%' OR referrer LIKE '%t.co%', 'Twitter / X',
            referrer LIKE '%linkedin%',                  'LinkedIn',
            referrer LIKE '%github%',                    'GitHub',
            referrer LIKE '%youtube%',                   'YouTube',
            referrer LIKE '%reddit%',                    'Reddit',
            domain(referrer)
          ) AS source,
          uniqExact(visitor_id) AS visitors
        FROM events
        WHERE site_id = {siteId:String}
          AND event = 'pageview'
          AND date BETWEEN {from:Date} AND {to:Date}
        GROUP BY source
        ORDER BY visitors DESC
        LIMIT 20
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    return result.json<any>();
  }

  async queryUtmCampaigns(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          utm_source,
          utm_medium,
          utm_campaign,
          uniqExact(visitor_id) AS visitors
        FROM events
        WHERE site_id = {siteId:String}
          AND utm_source != ''
          AND date BETWEEN {from:Date} AND {to:Date}
        GROUP BY utm_source, utm_medium, utm_campaign
        ORDER BY visitors DESC
        LIMIT 20
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    return result.json<any>();
  }

  async queryDevices(siteId: string, from: string, to: string) {
    const [browsers, os, devices, countries] = await Promise.all([
      this.client.query({
        query: `SELECT browser AS name, count() AS count FROM events
                WHERE site_id = {siteId:String} AND date BETWEEN {from:Date} AND {to:Date}
                  AND browser != '' GROUP BY browser ORDER BY count DESC LIMIT 10`,
        query_params: { siteId, from, to },
        format: 'JSONEachRow',
      }),
      this.client.query({
        query: `SELECT os AS name, count() AS count FROM events
                WHERE site_id = {siteId:String} AND date BETWEEN {from:Date} AND {to:Date}
                  AND os != '' GROUP BY os ORDER BY count DESC LIMIT 10`,
        query_params: { siteId, from, to },
        format: 'JSONEachRow',
      }),
      this.client.query({
        query: `SELECT device AS name, count() AS count FROM events
                WHERE site_id = {siteId:String} AND date BETWEEN {from:Date} AND {to:Date}
                  AND device != '' GROUP BY device ORDER BY count DESC LIMIT 5`,
        query_params: { siteId, from, to },
        format: 'JSONEachRow',
      }),
      this.client.query({
        query: `SELECT country AS name, uniqExact(visitor_id) AS count FROM events
                WHERE site_id = {siteId:String} AND date BETWEEN {from:Date} AND {to:Date}
                  AND country != '' GROUP BY country ORDER BY count DESC LIMIT 20`,
        query_params: { siteId, from, to },
        format: 'JSONEachRow',
      }),
    ]);
    return {
      browsers: await browsers.json<any>(),
      os: await os.json<any>(),
      devices: await devices.json<any>(),
      countries: await countries.json<any>(),
    };
  }

  async queryCustomEvents(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          event                        AS name,
          count()                      AS count,
          uniqExact(visitor_id)        AS unique_visitors
        FROM events
        WHERE site_id = {siteId:String}
          AND event NOT IN ('pageview', 'web_vital')
          AND date BETWEEN {from:Date} AND {to:Date}
        GROUP BY event
        ORDER BY count DESC
        LIMIT 50
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    return result.json<any>();
  }

  async queryWebVitals(siteId: string, from: string, to: string) {
    const result = await this.client.query({
      query: `
        SELECT
          avgIf(lcp, lcp IS NOT NULL)   AS avg_lcp,
          avgIf(fid, fid IS NOT NULL)   AS avg_fid,
          avgIf(cls, cls IS NOT NULL)   AS avg_cls,
          avgIf(ttfb, ttfb IS NOT NULL) AS avg_ttfb
        FROM events
        WHERE site_id = {siteId:String}
          AND date BETWEEN {from:Date} AND {to:Date}
      `,
      query_params: { siteId, from, to },
      format: 'JSONEachRow',
    });
    const rows = await result.json<any>();
    return rows[0] ?? {};
  }

  // ── Sites ─────────────────────────────────────────────────────────

  async insertSite(site: SiteRecord) {
    await this.client.insert({
      table: 'sites',
      values: [site],
      format: 'JSONEachRow',
    });
  }

  async getSiteByApiKey(apiKey: string): Promise<SiteRecord | null> {
    const result = await this.client.query({
      query: `SELECT * FROM sites FINAL WHERE api_key = {apiKey:String} AND deleted = 0 LIMIT 1`,
      query_params: { apiKey },
      format: 'JSONEachRow',
    });
    const rows = await result.json<SiteRecord>();
    return rows[0] ?? null;
  }

  async getAllSites(): Promise<SiteRecord[]> {
    const result = await this.client.query({
      query: `SELECT * FROM sites FINAL WHERE deleted = 0 ORDER BY created_at DESC`,
      format: 'JSONEachRow',
    });
    return result.json<SiteRecord>();
  }

  async deleteSite(id: string) {
    // Soft delete via ReplacingMergeTree
    const existing = await this.client.query({
      query: `SELECT * FROM sites FINAL WHERE id = {id:String} LIMIT 1`,
      query_params: { id },
      format: 'JSONEachRow',
    });
    const rows = await existing.json<SiteRecord>();
    if (!rows[0]) return;
    await this.client.insert({
      table: 'sites',
      values: [{ ...rows[0], deleted: 1 }],
      format: 'JSONEachRow',
    });
  }
}
