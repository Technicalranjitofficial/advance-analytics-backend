import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, OnModuleInit } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/realtime',
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(RealtimeGateway.name);
  private broadcastInterval: NodeJS.Timeout;

  constructor(private readonly redis: RedisService) {}

  onModuleInit() {
    // Broadcast active visitor counts every 3 seconds
    this.broadcastInterval = setInterval(() => this.broadcastAll(), 3000);
  }

  handleConnection(client: Socket) {
    this.logger.debug(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('subscribe')
  async onSubscribe(@MessageBody() data: { siteId: string }, @ConnectedSocket() client: Socket) {
    // Each client joins a room scoped to their site
    client.join(`site:${data.siteId}`);
    // Send initial state immediately
    const [active, pages] = await Promise.all([
      this.redis.getActiveVisitorCount(data.siteId),
      this.redis.getRecentPages(data.siteId),
    ]);
    client.emit('visitors', { siteId: data.siteId, active, pages });
  }

  @SubscribeMessage('unsubscribe')
  onUnsubscribe(@MessageBody() data: { siteId: string }, @ConnectedSocket() client: Socket) {
    client.leave(`site:${data.siteId}`);
  }

  private async broadcastAll() {
    const siteIds = await this.redis.getAllSiteIds();
    for (const siteId of siteIds) {
      const room = this.server.to(`site:${siteId}`);
      if (!room) continue;
      const [active, pages] = await Promise.all([
        this.redis.getActiveVisitorCount(siteId),
        this.redis.getRecentPages(siteId),
      ]);
      room.emit('visitors', { siteId, active, pages });
    }
  }
}
