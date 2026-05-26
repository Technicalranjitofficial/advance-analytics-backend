import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClickHouseModule } from './clickhouse/clickhouse.module';
import { RedisModule } from './redis/redis.module';
import { KafkaModule } from './kafka/kafka.module';
import { AuthModule } from './auth/auth.module';
import { SitesModule } from './sites/sites.module';
import { CollectorModule } from './collector/collector.module';
import { QueryModule } from './query/query.module';
import { RealtimeModule } from './realtime/realtime.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // 1000 requests per minute per IP
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }]),
    ClickHouseModule,
    RedisModule,
    KafkaModule,
    AuthModule,
    SitesModule,
    CollectorModule,
    QueryModule,
    RealtimeModule,
  ],
})
export class AppModule {}
