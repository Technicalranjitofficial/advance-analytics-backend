import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Kafka, Consumer, EachMessagePayload, SASLOptions } from 'kafkajs';
import { ClickHouseService, AnalyticsEvent } from '../clickhouse/clickhouse.service';

function buildKafkaConfig(clientId: string) {
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');
  const username = process.env.KAFKA_USERNAME;
  const password = process.env.KAFKA_PASSWORD;
  const mechanism = (process.env.KAFKA_SASL_MECHANISM || 'scram-sha-256') as SASLOptions['mechanism'];

  return {
    clientId,
    brokers,
    ...(username && password ? { sasl: { mechanism, username, password } as SASLOptions } : {}),
  };
}

const BATCH_SIZE = 500;
const FLUSH_INTERVAL_MS = 2000;

@Injectable()
export class KafkaConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaConsumer.name);
  private consumer: Consumer;
  private buffer: AnalyticsEvent[] = [];
  private flushTimer: NodeJS.Timeout;

  constructor(private readonly clickhouse: ClickHouseService) {}

  async onModuleInit() {
    const kafka = new Kafka({
      ...buildKafkaConfig('analytics-backend-consumer'),
      retry: { retries: 10, initialRetryTime: 500 },
    });

    this.consumer = kafka.consumer({
      groupId: 'analytics-clickhouse-writer',
      sessionTimeout: 30000,
    });

    await this.consumer.connect();
    await this.consumer.subscribe({ topic: 'analytics-events', fromBeginning: false });

    // Flush to ClickHouse on interval
    this.flushTimer = setInterval(() => this.flush(), FLUSH_INTERVAL_MS);

    await this.consumer.run({
      eachMessage: async ({ message }: EachMessagePayload) => {
        try {
          const event = JSON.parse(message.value!.toString()) as AnalyticsEvent;
          this.buffer.push(event);
          if (this.buffer.length >= BATCH_SIZE) await this.flush();
        } catch (err) {
          this.logger.error('Failed to parse event:', err);
        }
      },
    });

    this.logger.log('Kafka consumer running — draining to ClickHouse');
  }

  private async flush() {
    if (!this.buffer.length) return;
    const batch = this.buffer.splice(0);
    try {
      await this.clickhouse.insertEvents(batch);
      this.logger.debug(`Flushed ${batch.length} events to ClickHouse`);
    } catch (err) {
      this.logger.error(`Flush failed (${batch.length} events dropped):`, err.message);
    }
  }

  async onModuleDestroy() {
    clearInterval(this.flushTimer);
    await this.flush();
    await this.consumer.disconnect().catch(() => {});
  }
}
