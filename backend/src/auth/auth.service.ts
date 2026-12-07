import { Injectable, UnauthorizedException, ConflictException, Logger } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { RedisService } from '../common/services/redis.service';
import { hashRefreshToken, refreshTokensMatch } from './refresh-token.util';
import { isAccessTokenRevoked, revokeAccessTokens } from './token-revocation';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private redisService: RedisService,
  ) {}

  async register(registerDto: RegisterDto) {
    const { email, password, username, fullName } = registerDto;

    // Check if user exists
    // One message for both cases, so the answer does not say which emails have accounts.
    // (Signup can never fully hide this without email verification; the auth routes are also
    // rate limited per IP, see auth.controller.ts.)
    const [existingUser, existingUsername] = await Promise.all([
      this.usersService.findByEmail(email),
      this.usersService.findByUsername(username),
    ]);
    if (existingUser || existingUsername) {
      throw new ConflictException('Email or username is already in use');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = await this.usersService.create({
      email,
      password: hashedPassword,
      username,
      fullName,
    });

    // Generate tokens
    const tokens = await this.generateTokens(user._id.toString(), email);

    // Store refresh token
    await this.storeRefreshToken(user._id.toString(), tokens.refreshToken);

    this.logger.log(`User registered: ${email}`);

    return {
      user: {
        id: user._id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        avatar: user.avatar,
      },
      ...tokens,
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // Validate user
    const user = await this.validateUser(email, password);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Generate tokens
    const tokens = await this.generateTokens(user._id.toString(), email);

    // Store refresh token
    await this.storeRefreshToken(user._id.toString(), tokens.refreshToken);

    // Update last login
    await this.usersService.updateLastLogin(user._id.toString());

    this.logger.log(`User logged in: ${email}`);

    return {
      user: {
        id: user._id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        avatar: user.avatar,
      },
      ...tokens,
    };
  }

  async validateUser(email: string, password: string): Promise<any> {
    const user = await this.usersService.findByEmail(email);
    // Deactivated accounts cannot sign in; same answer as a wrong password.
    if (!user || user.isActive === false) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  async refreshTokens(userId: string, refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const sessionId = (payload as JwtPayload & { jti?: string }).jti;
    if (payload.sub !== userId || !sessionId) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // One key per session, so signing in on another device does not end this one.
    const tokenKey = this.refreshTokenKey(userId, sessionId);
    const lockKey = `lock:${tokenKey}`;

    // Try to acquire lock with expiry
    const lockAcquired = await this.redisService.set(lockKey, '1', 5, 'NX'); // 5 seconds lock with NX flag

    if (!lockAcquired) {
      throw new UnauthorizedException('Another refresh is in progress');
    }

    try {
      const storedHash = await this.redisService.get(tokenKey);
      if (!storedHash || !refreshTokensMatch(storedHash, refreshToken)) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const user = await this.usersService.findById(userId);
      if (!user || user.isActive === false) {
        throw new UnauthorizedException('User not found');
      }

      // Generate new tokens
      const tokens = await this.generateTokens(userId, user.email);

      // Rotate: the new token replaces this session's old one
      await this.storeRefreshToken(userId, tokens.refreshToken);
      await this.redisService.del(tokenKey);

      return tokens;
    } finally {
      // Always release the lock
      await this.redisService.del(lockKey);
    }
  }

  async logout(userId: string) {
    // Refuse access tokens already handed out, for as long as they would have stayed valid
    await revokeAccessTokens(
      this.redisService,
      userId,
      this.parseDurationToSeconds(this.configService.get<string>('JWT_EXPIRATION', '15m')),
    );
    // Revoke every session of this user (and the pre-session single key, if any)
    await this.redisService.del(`refresh_token:${userId}`);
    const client = this.redisService.getClient();
    let cursor = '0';
    do {
      const [next, keys] = await client.scan(
        cursor,
        'MATCH',
        `refresh_token:${userId}:*`,
        'COUNT',
        100,
      );
      cursor = next;
      if (keys.length) await client.del(...keys);
    } while (cursor !== '0');
    this.logger.log(`User logged out: ${userId}`);
  }

  private async generateTokens(userId: string, email: string) {
    const payload: JwtPayload = { sub: userId, email };

    const [accessToken, refreshToken] = await Promise.all([
      // ims = issued-at in ms, used by logout revocation (see token-revocation.ts)
      this.jwtService.signAsync(
        { ...payload, ims: Date.now() },
        {
          secret: this.configService.get<string>('JWT_SECRET'),
          expiresIn: this.configService.get<string>(
            'JWT_EXPIRATION',
            '15m',
          ) as JwtSignOptions['expiresIn'],
        },
      ),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>(
          'JWT_REFRESH_EXPIRATION',
          '7d',
        ) as JwtSignOptions['expiresIn'],
        // Unique id so two tokens issued in the same second differ; otherwise rotation is a no-op.
        jwtid: randomUUID(),
      }),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  private async storeRefreshToken(userId: string, refreshToken: string) {
    const expiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d');
    const ttlSeconds = this.parseDurationToSeconds(expiresIn);
    const { jti } = this.jwtService.decode(refreshToken) as { jti: string };
    await this.redisService.set(
      this.refreshTokenKey(userId, jti),
      hashRefreshToken(refreshToken),
      ttlSeconds,
    );
  }

  private refreshTokenKey(userId: string, sessionId: string): string {
    return `refresh_token:${userId}:${sessionId}`;
  }

  private parseDurationToSeconds(duration: string): number {
    const unit = duration.slice(-1);
    const value = parseInt(duration.slice(0, -1), 10);

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 3600;
      case 'd':
        return value * 86400;
      default:
        return 3600; // Default 1 hour
    }
  }

  async validateJwtPayload(payload: JwtPayload) {
    if (
      await isAccessTokenRevoked(
        this.redisService,
        payload as JwtPayload & { iat?: number; ims?: number },
      )
    ) {
      throw new UnauthorizedException('Token revoked');
    }
    const user = await this.usersService.findById(payload.sub);
    if (!user || user.isActive === false) {
      throw new UnauthorizedException('User not found');
    }
    return {
      userId: user._id.toString(),
      email: user.email,
    };
  }
}
