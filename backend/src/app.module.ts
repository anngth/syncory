import { Module } from '@nestjs/common';
import { validateEnv } from './config/env.validation';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { InvalidIdFilter } from './common/filters/invalid-id.filter';

// Modules
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { ChannelsModule } from './channels/channels.module';
import { MessagesModule } from './messages/messages.module';
import { FilesModule } from './files/files.module';
import { EmailModule } from './email/email.module';
import { GatewayModule } from './gateway/gateway.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnv,
    }),

    // Database
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI'),
        retryWrites: true,
        w: 'majority',
      }),
      inject: [ConfigService],
    }),

    // Rate limiting with tiered limits
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000, // 1 second
        limit: Number(process.env.THROTTLE_SHORT_LIMIT ?? 3), // Burst protection
      },
      {
        name: 'medium',
        ttl: 60000, // 1 minute
        limit: Number(process.env.THROTTLE_MEDIUM_LIMIT ?? 30), // Standard API calls
      },
      {
        name: 'long',
        ttl: 900000, // 15 minutes
        limit: Number(process.env.THROTTLE_LONG_LIMIT ?? 200), // Long term limit
      },
    ]),

    // Scheduler
    ScheduleModule.forRoot(),

    // Application modules
    CommonModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    ChannelsModule,
    MessagesModule,
    FilesModule,
    EmailModule,
    GatewayModule,
    HealthModule,
  ],
  providers: [
    // Malformed ids are a 400, not a 500
    { provide: APP_FILTER, useClass: InvalidIdFilter },
    // Global JWT Authentication Guard
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Global Rate Limiting Guard
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
