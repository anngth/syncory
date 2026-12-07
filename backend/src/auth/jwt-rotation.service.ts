import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface JwtKey {
  id: string;
  secret: string;
  createdAt: Date;
  expiresAt: Date;
}

@Injectable()
export class JwtRotationService implements OnModuleInit {
  private readonly logger = new Logger(JwtRotationService.name);
  private keys: JwtKey[] = [];
  private rotationInterval: NodeJS.Timeout;
  private rotating = false;
  private readonly ROTATION_INTERVAL = 30 * 24 * 60 * 60 * 1000; // 30 days
  // setInterval delay must stay below 2^31-1 ms. A 30-day value overflows and fires every 1 ms.
  private readonly CHECK_INTERVAL = 60 * 60 * 1000; // 1 hour
  private readonly KEY_LIFETIME = 60 * 24 * 60 * 60 * 1000; // 60 days
  private readonly KEYS_FILE_PATH: string;
  private readonly ROTATION_ENABLED: boolean;

  constructor(private readonly configService: ConfigService) {
    this.KEYS_FILE_PATH = this.configService.get<string>(
      'JWT_KEYS_FILE_PATH',
      path.join(process.cwd(), '.jwt-keys.json'),
    );
    const rotationFlag = this.configService.get<string | boolean>('JWT_ROTATION_ENABLED', false);
    // Env files yield the string "false", which is truthy and would turn rotation on.
    this.ROTATION_ENABLED =
      rotationFlag === true || rotationFlag === 'true' || rotationFlag === '1';
  }

  async onModuleInit() {
    if (!this.ROTATION_ENABLED) {
      this.logger.log('JWT key rotation is disabled');
      return;
    }

    await this.loadKeys();

    this.rotationInterval = setInterval(() => void this.rotateKeysIfDue(), this.CHECK_INTERVAL);

    this.logger.log('JWT rotation service initialized');
  }

  onModuleDestroy() {
    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
    }
  }

  /**
   * Get the current active key for signing new tokens
   */
  getCurrentKey(): JwtKey | null {
    if (!this.ROTATION_ENABLED) {
      return null;
    }

    const now = new Date();
    const activeKey = this.keys.find((k) => k.expiresAt > now);

    if (!activeKey) {
      this.logger.warn('No active JWT key found');
    }

    return activeKey || null;
  }

  /**
   * Get a key by its ID for verifying tokens
   */
  getKeyById(keyId: string): JwtKey | null {
    if (!this.ROTATION_ENABLED) {
      return null;
    }

    return this.keys.find((k) => k.id === keyId) || null;
  }

  /**
   * Get all valid keys (for verification)
   */
  getAllValidKeys(): JwtKey[] {
    if (!this.ROTATION_ENABLED) {
      return [];
    }

    const now = new Date();
    return this.keys.filter((k) => k.expiresAt > now);
  }

  /**
   * Manually trigger key rotation
   */
  private async rotateKeysIfDue(): Promise<void> {
    const newest = this.keys.reduce(
      (max, key) => Math.max(max, new Date(key.createdAt).getTime()),
      0,
    );
    if (this.keys.length === 0 || Date.now() - newest >= this.ROTATION_INTERVAL) {
      await this.rotateKeys();
    }
  }

  async rotateKeys(): Promise<void> {
    if (!this.ROTATION_ENABLED) {
      this.logger.warn('Cannot rotate keys: rotation is disabled');
      return;
    }
    if (this.rotating) return;
    this.rotating = true;

    this.logger.log('Starting JWT key rotation');

    try {
      // Generate new key
      const newKey: JwtKey = {
        id: crypto.randomUUID(),
        secret: crypto.randomBytes(64).toString('hex'),
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + this.KEY_LIFETIME),
      };

      // Add to active keys
      this.keys.push(newKey);

      // Remove expired keys
      const now = new Date();
      const expiredCount = this.keys.length;
      this.keys = this.keys.filter((k) => k.expiresAt > now);
      const removedCount = expiredCount - this.keys.length;

      // Save to storage
      await this.saveKeys();

      this.logger.log(
        `JWT key rotation completed. New key ID: ${newKey.id}, Removed ${removedCount} expired keys, Active keys: ${this.keys.length}`,
      );
    } catch (error) {
      this.logger.error('Failed to rotate JWT keys:', error);
      throw error;
    } finally {
      this.rotating = false;
    }
  }

  /**
   * Load keys from secure storage
   */
  private async loadKeys(): Promise<void> {
    try {
      const fileExists = await fs
        .access(this.KEYS_FILE_PATH)
        .then(() => true)
        .catch(() => false);

      if (fileExists) {
        const data = await fs.readFile(this.KEYS_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(data);

        // Convert date strings back to Date objects
        this.keys = parsed.map((key: any) => ({
          ...key,
          createdAt: new Date(key.createdAt),
          expiresAt: new Date(key.expiresAt),
        }));

        this.logger.log(`Loaded ${this.keys.length} JWT keys from storage`);
      } else {
        // Initialize with first key
        this.logger.log('No existing keys found, creating initial key');
        await this.rotateKeys();
      }

      // Clean up expired keys
      const now = new Date();
      const beforeCount = this.keys.length;
      this.keys = this.keys.filter((k) => k.expiresAt > now);
      const removedCount = beforeCount - this.keys.length;

      if (removedCount > 0) {
        this.logger.log(`Removed ${removedCount} expired keys during load`);
        await this.saveKeys();
      }

      // Ensure we have at least one active key
      if (this.keys.length === 0) {
        this.logger.warn('No active keys found, creating new key');
        await this.rotateKeys();
      }
    } catch (error) {
      this.logger.error('Failed to load JWT keys:', error);
      // Initialize with a new key if loading fails
      await this.rotateKeys();
    }
  }

  /**
   * Save keys to secure storage
   */
  private async saveKeys(): Promise<void> {
    try {
      const data = JSON.stringify(this.keys, null, 2);
      await fs.writeFile(this.KEYS_FILE_PATH, data, { mode: 0o600 }); // Restrict permissions
      this.logger.debug(`Saved ${this.keys.length} JWT keys to storage`);
    } catch (error) {
      this.logger.error('Failed to save JWT keys:', error);
      throw error;
    }
  }

  /**
   * Get key statistics
   */
  getKeyStats(): {
    totalKeys: number;
    activeKeys: number;
    oldestKeyAge: number;
    newestKeyAge: number;
  } {
    if (!this.ROTATION_ENABLED || this.keys.length === 0) {
      return {
        totalKeys: 0,
        activeKeys: 0,
        oldestKeyAge: 0,
        newestKeyAge: 0,
      };
    }

    const now = new Date();
    const activeKeys = this.keys.filter((k) => k.expiresAt > now);
    const ages = this.keys.map((k) => now.getTime() - k.createdAt.getTime());

    return {
      totalKeys: this.keys.length,
      activeKeys: activeKeys.length,
      oldestKeyAge: Math.max(...ages),
      newestKeyAge: Math.min(...ages),
    };
  }
}
