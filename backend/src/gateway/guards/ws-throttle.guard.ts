import { Injectable, ExecutionContext, Logger, CanActivate } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Socket } from 'socket.io';
import { RedisService } from '../../common/services/redis.service';

@Injectable()
export class WsThrottleGuard implements CanActivate {
  private readonly logger = new Logger(WsThrottleGuard.name);

  constructor(private redisService: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient<Socket>();
    const userId = client.data?.userId;

    if (!userId) {
      // If no userId, connection hasn't been authenticated yet
      return true;
    }

    const key = `ws_throttle:${userId}`;

    try {
      // Get current count
      const currentCount = await this.redisService.get(key);
      const count = currentCount ? parseInt(currentCount, 10) : 0;

      if (count >= 10) {
        this.logger.warn(`WebSocket rate limit exceeded for user ${userId}`);
        throw new ThrottlerException('Too many WebSocket events. Please slow down.');
      }

      // Increment counter
      if (count === 0) {
        await this.redisService.set(key, '1', 1); // 1 second TTL
      } else {
        await this.redisService.getClient().incr(key);
      }

      return true;
    } catch (error) {
      if (error instanceof ThrottlerException) {
        throw error;
      }
      this.logger.error('Error in WebSocket throttle guard:', error);
      return true; // Fail open to not block legitimate traffic on Redis issues
    }
  }
}
