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
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isAccessTokenRevoked } from '../auth/token-revocation';
import { ChannelsService } from '../channels/channels.service';
import { UsersService } from '../users/users.service';
import { CacheService } from '../common/services/cache.service';
import { RedisService } from '../common/services/redis.service';
import { UserStatus } from '../users/schemas/user.schema';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
    credentials: true,
  },
  namespace: '/presence',
})
export class PresenceGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(PresenceGateway.name);

  constructor(
    private channelsService: ChannelsService,
    private usersService: UsersService,
    private cacheService: CacheService,
    private redisService: RedisService,
    private jwtService: JwtService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token || client.handshake.headers.authorization?.split(' ')[1];

      if (!token) {
        this.logger.warn('Presence connection rejected: No token provided');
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

      // Set user online
      await this.setUserPresence(userId, UserStatus.ONLINE);

      this.logger.log(`Presence connected: ${client.id} (User: ${userId})`);
    } catch (error) {
      this.logger.error('Presence connection error:', error.message);
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket) {
    const userId = client.data.userId;

    if (userId) {
      // Check if user has other active connections
      const sockets = await this.server.in(`user:${userId}`).fetchSockets();

      if (sockets.length === 0) {
        // No more connections, set user offline
        await this.setUserPresence(userId, UserStatus.OFFLINE);
      }
    }

    this.logger.log(`Presence disconnected: ${client.id}`);
  }

  @SubscribeMessage('joinWorkspace')
  async handleJoinWorkspace(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { workspaceId: string },
  ) {
    const { workspaceId } = data ?? ({} as { workspaceId: string });
    const userId = client.data.userId;

    // Only members may see who is online, or be announced as online, in a workspace.
    try {
      await this.channelsService.assertWorkspaceMember(workspaceId, userId);
    } catch {
      client.emit('error', { message: 'Not a member of this workspace' });
      return;
    }

    // Join workspace room
    await client.join(`workspace:${workspaceId}`);
    await client.join(`user:${userId}`);

    // Set user online in this workspace
    await this.redisService.setAdd(this.cacheService.getOnlineUsersKey(workspaceId), userId);

    this.logger.log(`User ${userId} joined workspace ${workspaceId} presence`);

    // Broadcast user online status to workspace
    this.server.to(`workspace:${workspaceId}`).emit('userOnline', {
      userId,
      status: UserStatus.ONLINE,
      timestamp: new Date(),
    });

    // Send current online users to the joining user
    const onlineUsers = await this.redisService.setMembers(
      this.cacheService.getOnlineUsersKey(workspaceId),
    );

    client.emit('onlineUsers', { users: onlineUsers });
  }

  @SubscribeMessage('leaveWorkspace')
  async handleLeaveWorkspace(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { workspaceId: string },
  ) {
    const { workspaceId } = data ?? ({} as { workspaceId: string });
    const userId = client.data.userId;
    if (!this.inWorkspace(client, workspaceId)) return;

    await client.leave(`workspace:${workspaceId}`);

    // Remove from online users
    await this.redisService.setRemove(this.cacheService.getOnlineUsersKey(workspaceId), userId);

    this.logger.log(`User ${userId} left workspace ${workspaceId} presence`);

    // Broadcast user offline status
    this.server.to(`workspace:${workspaceId}`).emit('userOffline', {
      userId,
      status: UserStatus.OFFLINE,
      timestamp: new Date(),
    });
  }

  @SubscribeMessage('updateStatus')
  async handleUpdateStatus(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { status: UserStatus; statusMessage?: string; workspaceId: string },
  ) {
    const userId = client.data.userId;
    if (!Object.values(UserStatus).includes(data?.status)) {
      client.emit('error', { message: 'Invalid status' });
      return;
    }

    try {
      // Update user status in database
      await this.usersService.updateStatus(userId, {
        status: data.status,
        statusMessage: data.statusMessage,
      });

      // Update presence in cache
      await this.setUserPresence(userId, data.status);

      this.logger.log(`User ${userId} status updated to ${data.status}`);

      // Broadcast status change to workspace (only one this socket joined as a member)
      if (!this.inWorkspace(client, data.workspaceId)) return;
      this.server.to(`workspace:${data.workspaceId}`).emit('statusChanged', {
        userId,
        status: data.status,
        statusMessage: data.statusMessage,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error('Error updating status:', error.message);
      client.emit('error', { message: 'Failed to update status' });
    }
  }

  @SubscribeMessage('getOnlineUsers')
  async handleGetOnlineUsers(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { workspaceId: string },
  ) {
    if (!this.inWorkspace(client, data?.workspaceId)) {
      client.emit('error', { message: 'Not a member of this workspace' });
      return;
    }
    try {
      const onlineUsers = await this.redisService.setMembers(
        this.cacheService.getOnlineUsersKey(data.workspaceId),
      );

      client.emit('onlineUsers', { users: onlineUsers });
    } catch (error) {
      this.logger.error('Error getting online users:', error.message);
      client.emit('error', { message: 'Failed to get online users' });
    }
  }

  // Helper methods

  /** Set by joinWorkspace, which checks membership. */
  private inWorkspace(client: Socket, workspaceId: string): boolean {
    return typeof workspaceId === 'string' && client.rooms.has(`workspace:${workspaceId}`);
  }

  private async setUserPresence(userId: string, status: UserStatus): Promise<void> {
    const presenceKey = this.cacheService.getUserPresenceKey(userId);
    await this.cacheService.set(presenceKey, { status, timestamp: new Date() }, 300); // 5 min TTL
  }

  async broadcastToWorkspace(workspaceId: string, event: string, data: any) {
    this.server.to(`workspace:${workspaceId}`).emit(event, data);
  }
}
