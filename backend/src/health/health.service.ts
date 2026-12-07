import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { RedisService } from '../common/services/redis.service';

export interface ServiceHealth {
  status: 'up' | 'down';
  responseTime?: number;
  error?: string;
}

export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  services: {
    mongodb: ServiceHealth;
    redis: ServiceHealth;
  };
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    @InjectConnection() private readonly mongoConnection: Connection,
    private readonly redisService: RedisService,
  ) {}

  async check(): Promise<HealthCheckResult> {
    const [mongoHealth, redisHealth] = await Promise.all([this.checkMongoDB(), this.checkRedis()]);

    const allHealthy = mongoHealth.status === 'up' && redisHealth.status === 'up';
    const anyDown = mongoHealth.status === 'down' || redisHealth.status === 'down';

    return {
      status: allHealthy ? 'healthy' : anyDown ? 'unhealthy' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        mongodb: mongoHealth,
        redis: redisHealth,
      },
    };
  }

  async checkReadiness(): Promise<{ status: string; ready: boolean }> {
    const health = await this.check();
    const ready = health.status === 'healthy' || health.status === 'degraded';

    return {
      status: ready ? 'ok' : 'not ready',
      ready,
    };
  }

  private async checkMongoDB(): Promise<ServiceHealth> {
    const startTime = Date.now();

    try {
      // Check connection state
      if (this.mongoConnection.readyState !== 1) {
        return {
          status: 'down',
          error: 'MongoDB connection not ready',
        };
      }

      const db = this.mongoConnection.db;
      if (!db) {
        return {
          status: 'down',
          error: 'MongoDB handle is not ready',
          responseTime: Date.now() - startTime,
        };
      }

      await db.admin().ping();

      const responseTime = Date.now() - startTime;

      return {
        status: 'up',
        responseTime,
      };
    } catch (error) {
      this.logger.error('MongoDB health check failed:', error.message);
      return {
        status: 'down',
        error: error.message,
        responseTime: Date.now() - startTime,
      };
    }
  }

  private async checkRedis(): Promise<ServiceHealth> {
    const startTime = Date.now();

    try {
      const client = this.redisService.getClient();

      // Check if client is ready
      if (client.status !== 'ready') {
        return {
          status: 'down',
          error: `Redis client status: ${client.status}`,
        };
      }

      // Perform a simple ping
      await client.ping();

      const responseTime = Date.now() - startTime;

      return {
        status: 'up',
        responseTime,
      };
    } catch (error) {
      this.logger.error('Redis health check failed:', error.message);
      return {
        status: 'down',
        error: error.message,
        responseTime: Date.now() - startTime,
      };
    }
  }
}
