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
import { Logger, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isAccessTokenRevoked } from '../auth/token-revocation';
import { MessagesService } from '../messages/messages.service';
import { ChannelsService } from '../channels/channels.service';
import { CacheService } from '../common/services/cache.service';
import { RedisService } from '../common/services/redis.service';
import { WsThrottleGuard } from './guards/ws-throttle.guard';
import { ConfigService } from '@nestjs/config';
import { refId } from '../common/utils/ref-id.util';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
    credentials: true,
  },
  namespace: '/chat',
})
@UseGuards(WsThrottleGuard)
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private readonly TOKEN_REVALIDATION_INTERVAL = 300000; // 5 minutes
  private tokenCheckIntervals: Map<string, NodeJS.Timeout> = new Map();

  constructor(
    private messagesService: MessagesService,
    private channelsService: ChannelsService,
    private cacheService: CacheService,
    private redisService: RedisService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token || client.handshake.headers.authorization?.split(' ')[1];

      if (!token) {
        this.logger.warn('Client connection rejected: No token provided');
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token);
      if (await isAccessTokenRevoked(this.redisService, payload)) {
        throw new Error('Token revoked');
      }
      const userId = payload.sub;

      // Store user data in socket
      client.data.userId = userId;
      client.data.email = payload.email;

      this.logger.log(`Client connected: ${client.id} (User: ${userId})`);
    } catch (error) {
      this.logger.error('Client connection error:', error.message);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('joinChannel')
  async handleJoinChannel(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data;
    const userId = client.data.userId;

    try {
      // Verify user has access to channel
      const channel = await this.channelsService.findById(channelId);
      if (!this.channelsService.isMember(channel, userId)) {
        client.emit('error', { message: 'Not a member of this channel' });
        return;
      }

      // Join channel room
      await client.join(`channel:${channelId}`);

      this.logger.log(`User ${userId} joined channel ${channelId}`);

      // Notify others in channel
      client.to(`channel:${channelId}`).emit('userJoined', {
        userId,
        channelId,
      });

      client.emit('joinedChannel', { channelId });
    } catch (error) {
      this.logger.error('Error joining channel:', error.message);
      client.emit('error', { message: 'Failed to join channel' });
    }
  }

  @SubscribeMessage('leaveChannel')
  async handleLeaveChannel(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channelId: string },
  ) {
    const { channelId } = data;
    const userId = client.data.userId;

    await client.leave(`channel:${channelId}`);

    this.logger.log(`User ${userId} left channel ${channelId}`);

    // Notify others in channel
    client.to(`channel:${channelId}`).emit('userLeft', {
      userId,
      channelId,
    });
  }

  @SubscribeMessage('sendMessage')
  async handleMessage(@ConnectedSocket() client: Socket, @MessageBody() data: any) {
    const userId = client.data.userId;

    try {
      // Membership is required even for public channels. assertCanRead would let non-members send there.
      const channel = await this.channelsService.findById(data.channelId);
      if (!this.channelsService.isMember(channel, userId)) {
        client.emit('error', { message: 'Not a member of this channel' });
        return;
      }

      // Pass only client-owned fields; the service validates them and sets the rest.
      const message = await this.messagesService.create(
        {
          content: data?.content,
          type: data?.type,
          channelId: data?.channelId,
          workspaceId: data?.workspaceId,
          parentId: data?.parentId,
          mentions: data?.mentions,
          attachments: data?.attachments,
        },
        userId,
      );

      // Broadcast to channel
      this.server.to(`channel:${refId(message.channelId)}`).emit('newMessage', message);

      this.logger.log(`Message sent by ${userId} in channel ${data.channelId}`);
    } catch (error) {
      this.logger.error('Error sending message:', error.message);
      client.emit('error', { message: 'Failed to send message' });
    }
  }

  @SubscribeMessage('editMessage')
  async handleEditMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; content: string },
  ) {
    const userId = client.data.userId;

    try {
      const message = await this.messagesService.update(
        data.messageId,
        { content: data.content },
        userId,
      );

      // Broadcast to channel
      this.server.to(`channel:${message.channelId}`).emit('messageEdited', message);

      this.logger.log(`Message ${data.messageId} edited by ${userId}`);
    } catch (error) {
      this.logger.error('Error editing message:', error.message);
      client.emit('error', { message: 'Failed to edit message' });
    }
  }

  @SubscribeMessage('deleteMessage')
  async handleDeleteMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; channelId: string },
  ) {
    const userId = client.data.userId;

    try {
      const channelId = await this.messagesService.delete(data.messageId, userId);

      // Broadcast to the message's own channel, not one named by the client
      this.server.to(`channel:${channelId}`).emit('messageDeleted', {
        messageId: data.messageId,
      });

      this.logger.log(`Message ${data.messageId} deleted by ${userId}`);
    } catch (error) {
      this.logger.error('Error deleting message:', error.message);
      client.emit('error', { message: 'Failed to delete message' });
    }
  }

  @SubscribeMessage('addReaction')
  async handleAddReaction(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; emoji: string; channelId: string },
  ) {
    const userId = client.data.userId;

    try {
      const message = await this.messagesService.addReaction(
        data.messageId,
        { emoji: data.emoji },
        userId,
      );

      // Broadcast to the message's own channel, not one named by the client
      this.server.to(`channel:${refId(message.channelId)}`).emit('reactionAdded', {
        messageId: data.messageId,
        emoji: data.emoji,
        userId,
        reactions: message.reactions,
      });

      this.logger.log(`Reaction added to message ${data.messageId} by ${userId}`);
    } catch (error) {
      this.logger.error('Error adding reaction:', error.message);
      client.emit('error', { message: 'Failed to add reaction' });
    }
  }

  @SubscribeMessage('removeReaction')
  async handleRemoveReaction(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { messageId: string; emoji: string; channelId: string },
  ) {
    const userId = client.data.userId;

    try {
      const message = await this.messagesService.removeReaction(data.messageId, data.emoji, userId);

      // Broadcast to the message's own channel, not one named by the client
      this.server.to(`channel:${refId(message.channelId)}`).emit('reactionRemoved', {
        messageId: data.messageId,
        emoji: data.emoji,
        userId,
        reactions: message.reactions,
      });

      this.logger.log(`Reaction removed from message ${data.messageId} by ${userId}`);
    } catch (error) {
      this.logger.error('Error removing reaction:', error.message);
      client.emit('error', { message: 'Failed to remove reaction' });
    }
  }

  // Method to send message from outside gateway
  sendMessageToChannel(channelId: string, event: string, data: any) {
    this.server.to(`channel:${channelId}`).emit(event, data);
  }

  // Method to notify channel deletion
  sendChannelDeleted(channelId: string): void {
    this.logger.log(`Broadcasting channel deletion: ${channelId}`);
    this.server.to(`channel:${channelId}`).emit('channelDeleted', { channelId });
  }

  // Method to close all rooms for a channel
  async closeChannelRooms(channelId: string): Promise<void> {
    const roomName = `channel:${channelId}`;
    const room = this.server.sockets.adapter.rooms.get(roomName);

    if (room) {
      this.logger.log(`Closing WebSocket room: ${roomName} (${room.size} connections)`);

      for (const socketId of room) {
        const socket = this.server.sockets.sockets.get(socketId);
        if (socket) {
          await socket.leave(roomName);
          // Optionally notify the client
          socket.emit('forcedLeaveChannel', { channelId, reason: 'Channel deleted' });
        }
      }

      this.logger.log(`Closed WebSocket room: ${roomName}`);
    }
  }
}
