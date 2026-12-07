import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis.service';
import * as zlib from 'zlib';
import { promisify } from 'util';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);
// JSON never starts with this, so it cannot collide with an uncompressed value.
const COMPRESSED_PREFIX = 'gz:';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly DEFAULT_TTL = 3600; // 1 hour
  private readonly COMPRESSION_THRESHOLD = 1024; // 1KB - compress if data > 1KB

  constructor(private redisService: RedisService) {}

  async get<T>(key: string): Promise<T | null> {
    try {
      const data = await this.redisService.get(key);
      if (!data) return null;

      // Compressed values carry their own marker, so one GET sees a consistent value.
      if (data.startsWith(COMPRESSED_PREFIX)) {
        const decompressed = await gunzip(
          Buffer.from(data.slice(COMPRESSED_PREFIX.length), 'base64'),
        );
        return JSON.parse(decompressed.toString()) as T;
      }

      return JSON.parse(data) as T;
    } catch (error) {
      this.logger.error(`Cache get error for key ${key}:`, error);
      return null;
    }
  }

  async set<T>(key: string, value: T, ttl: number = this.DEFAULT_TTL): Promise<void> {
    try {
      const data = JSON.stringify(value);

      // Compress if data > 1KB
      if (data.length > this.COMPRESSION_THRESHOLD) {
        const compressed = await gzip(Buffer.from(data));
        // A separate ":compressed" flag key raced with concurrent reads; keep the marker in the value.
        await this.redisService.set(key, COMPRESSED_PREFIX + compressed.toString('base64'), ttl);

        this.logger.debug(
          `Cache compressed: ${key} (${data.length} -> ${compressed.length} bytes, ${Math.round((1 - compressed.length / data.length) * 100)}% saved)`,
        );
      } else {
        await this.redisService.set(key, data, ttl);
      }
    } catch (error) {
      this.logger.error(`Cache set error for key ${key}:`, error);
    }
  }

  async delete(keyOrPattern: string): Promise<void> {
    try {
      // Check if it's a pattern (contains *)
      if (keyOrPattern.includes('*')) {
        await this.deletePattern(keyOrPattern);
      } else {
        await this.redisService.del(keyOrPattern);
        // Also delete compression metadata if exists
        await this.redisService.del(`${keyOrPattern}:compressed`);
      }
    } catch (error) {
      this.logger.error(`Cache delete error for key ${keyOrPattern}:`, error);
    }
  }

  private async deletePattern(pattern: string): Promise<void> {
    try {
      const client = this.redisService.getClient();
      const keys: string[] = [];
      let cursor = '0';
      do {
        const [next, batch] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = next;
        keys.push(...batch);
      } while (cursor !== '0');
      if (keys.length > 0) {
        // Also delete compression metadata
        const compressionKeys = keys.map((key) => `${key}:compressed`);
        await client.del(...keys, ...compressionKeys);
        this.logger.log(`Deleted ${keys.length} keys matching pattern: ${pattern}`);
      }
    } catch (error) {
      this.logger.error(`Cache delete pattern error for ${pattern}:`, error);
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      return await this.redisService.exists(key);
    } catch (error) {
      this.logger.error(`Cache exists error for key ${key}:`, error);
      return false;
    }
  }

  // Cache key generators
  getUserKey(userId: string): string {
    return `user:${userId}`;
  }

  getWorkspaceKey(workspaceId: string): string {
    return `workspace:${workspaceId}`;
  }

  getChannelKey(channelId: string): string {
    return `channel:${channelId}`;
  }

  getMessageKey(messageId: string): string {
    return `message:${messageId}`;
  }

  getUserWorkspacesKey(userId: string): string {
    return `user:${userId}:workspaces`;
  }

  getWorkspaceChannelsKey(workspaceId: string): string {
    return `workspace:${workspaceId}:channels`;
  }

  getChannelMessagesKey(channelId: string, page?: number, limit?: number): string {
    if (page && limit) {
      return `channel:${channelId}:messages:${page}:${limit}`;
    }
    return `channel:${channelId}:messages`;
  }

  getUserPresenceKey(userId: string): string {
    return `presence:${userId}`;
  }

  getOnlineUsersKey(workspaceId: string): string {
    return `workspace:${workspaceId}:online`;
  }

  getTypingUsersKey(channelId: string): string {
    return `channel:${channelId}:typing`;
  }
}
