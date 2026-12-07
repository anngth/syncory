import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isAccessTokenRevoked } from '../auth/token-revocation';
import { ChannelsService } from '../channels/channels.service';
import { CacheService } from '../common/services/cache.service';
import { RedisService } from '../common/services/redis.service';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
    credentials: true,
  },
  namespace: '/typing',
})
export class TypingGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(TypingGateway.name);
  private typingTimeouts: Map<string, NodeJS.Timeout> = new Map();
  private cleanupInterval: NodeJS.Timeout;
  private readonly CLEANUP_INTERVAL = 60000; // 1 minute
  private readonly TYPING_TIMEOUT = 5000; // 5 seconds

  constructor(
    private channelsService: ChannelsService,
    private cacheService: CacheService,
    private redisService: RedisService,
    private jwtService: JwtService,
  ) {
    // Start periodic cleanup to prevent memory leaks
    this.startPeriodicCleanup();
  }

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token || client.handshake.headers.authorization?.split(' ')[1];

      if (!token) {
        this.logger.warn('Typing connection rejected: No token provided');
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token);
      if (await isAccessTokenRevoked(this.redisService, payload)) {
        throw new Error('Token revoked');
      }
      const userId = payload.sub;

      client.data.userId = userId;
      client.data.email = payload.email;

      this.logger.log(`Typing connected: ${client.id} (User: ${userId})`);
    } catch (error) {
      this.logger.error('Typing connection error:', error.message);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;

    // Clean up any typing indicators
    this.typingTimeouts.forEach((timeout, key) => {
      if (key.startsWith(`${userId}:`)) {
        clearTimeout(timeout);
        this.typingTimeouts.delete(key);
      }
    });

    this.logger.log(`Typing disconnected: ${client.id}`);
  }

  @SubscribeMessage('startTyping')
  async handleStartTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data;
    const userId = client.data.userId;
    const timeoutKey = `${userId}:${channelId}`;
    if (!this.inChannel(client, channelId)) return;

    try {
      // Add user to typing set in cache
      await this.redisService.setAdd(this.cacheService.getTypingUsersKey(channelId), userId);
      await this.redisService.expire(this.cacheService.getTypingUsersKey(channelId), 10);

      // Broadcast typing indicator to channel (except sender)
      client.to(`channel:${channelId}`).emit('userTyping', {
        userId,
        channelId,
        isTyping: true,
      });

      // Clear existing timeout
      if (this.typingTimeouts.has(timeoutKey)) {
        clearTimeout(this.typingTimeouts.get(timeoutKey));
      }

      // Auto-stop typing after configured timeout
      const timeout = setTimeout(async () => {
        await this.stopTyping(userId, channelId);
        this.typingTimeouts.delete(timeoutKey);
      }, this.TYPING_TIMEOUT);

      this.typingTimeouts.set(timeoutKey, timeout);
    } catch (error) {
      this.logger.error('Error starting typing:', error.message);
    }
  }

  @SubscribeMessage('stopTyping')
  async handleStopTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data;
    const userId = client.data.userId;
    const timeoutKey = `${userId}:${channelId}`;
    if (!this.inChannel(client, channelId)) return;

    try {
      await this.stopTyping(userId, channelId);

      // Clear timeout
      if (this.typingTimeouts.has(timeoutKey)) {
        clearTimeout(this.typingTimeouts.get(timeoutKey));
        this.typingTimeouts.delete(timeoutKey);
      }

      // Broadcast stop typing to channel
      client.to(`channel:${channelId}`).emit('userTyping', {
        userId,
        channelId,
        isTyping: false,
      });
    } catch (error) {
      this.logger.error('Error stopping typing:', error.message);
    }
  }

  @SubscribeMessage('joinChannel')
  async handleJoinChannel(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data ?? ({} as { channelId: string });
    try {
      // Same rule as the chat gateway: only channel members hear or send typing events.
      const channel = await this.channelsService.findById(channelId);
      if (!this.channelsService.isMember(channel, client.data.userId)) {
        client.emit('error', { message: 'Not a member of this channel' });
        return;
      }
    } catch {
      client.emit('error', { message: 'Failed to join channel' });
      return;
    }
    await client.join(`channel:${channelId}`);
    this.logger.log(`Client ${client.id} joined typing channel ${channelId}`);
  }

  @SubscribeMessage('leaveChannel')
  async handleLeaveChannel(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data;
    const userId = client.data.userId;

    await client.leave(`channel:${channelId}`);
    await this.stopTyping(userId, channelId);

    this.logger.log(`Client ${client.id} left typing channel ${channelId}`);
  }

  @SubscribeMessage('getTypingUsers')
  async handleGetTypingUsers(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    if (!this.inChannel(client, data?.channelId)) return;
    try {
      const typingUsers = await this.redisService.setMembers(
        this.cacheService.getTypingUsersKey(data.channelId),
      );

      client.emit('typingUsers', { channelId: data.channelId, users: typingUsers });
    } catch (error) {
      this.logger.error('Error getting typing users:', error.message);
    }
  }

  // Helper methods
  private async stopTyping(userId: string, channelId: string): Promise<void> {
    await this.redisService.setRemove(this.cacheService.getTypingUsersKey(channelId), userId);
  }

  private startPeriodicCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      const timeoutCount = this.typingTimeouts.size;
      if (timeoutCount > 0) {
        this.logger.debug(`Periodic cleanup: ${timeoutCount} typing timeouts active`);
      }
    }, this.CLEANUP_INTERVAL);
  }

  // Method to cleanup entire channel (called when channel is deleted)
  async cleanupChannel(channelId: string): Promise<void> {
    this.logger.log(`Cleaning up typing state for channel: ${channelId}`);

    // Clear all typing timeouts for this channel
    this.typingTimeouts.forEach((timeout, key) => {
      if (key.endsWith(`:${channelId}`)) {
        clearTimeout(timeout);
        this.typingTimeouts.delete(key);
      }
    });

    // Clear Redis typing users set
    const typingKey = this.cacheService.getTypingUsersKey(channelId);
    await this.cacheService.delete(typingKey);

    this.logger.log(`Typing state cleaned up for channel: ${channelId}`);
  }

  // Cleanup on module destroy
  onModuleDestroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // Clear all timeouts
    this.typingTimeouts.forEach((timeout) => clearTimeout(timeout));
    this.typingTimeouts.clear();
  }

  /** Typing events are accepted only for channels this socket joined (joinChannel checks membership). */
  private inChannel(client: Socket, channelId: string): boolean {
    return typeof channelId === 'string' && client.rooms.has(`channel:${channelId}`);
  }
}
