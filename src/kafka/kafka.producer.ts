import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Kafka, Producer, SASLOptions } from 'kafkajs';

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

@Injectable()
export class KafkaProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaProducer.name);
  private producer: Producer;

  async onModuleInit() {
    const kafka = new Kafka({
      ...buildKafkaConfig('analytics-backend-producer'),
      retry: { retries: 5, initialRetryTime: 300 },
    });
    this.producer = kafka.producer({
      allowAutoTopicCreation: true,
    });
    await this.producer.connect();
    this.logger.log('Kafka producer connected');
  }

  async sendEvent(event: object) {
    await this.producer.send({
      topic: 'analytics-events',
      messages: [{ value: JSON.stringify(event) }],
    });
  }

  async onModuleDestroy() {
    await this.producer.disconnect().catch(() => {});
  }
}
