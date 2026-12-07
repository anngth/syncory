import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { capSearchLimit, escapeRegex, normalizeSearchQuery } from '../common/utils/search-query';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User } from './schemas/user.schema';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { CacheService } from '../common/services/cache.service';
import * as crypto from 'crypto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<User>,
    private cacheService: CacheService,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const user = new this.userModel(createUserDto);
    await user.save();

    // Cache user
    await this.cacheUser(user);

    this.logger.log(`User created: ${user.email}`);
    return user;
  }

  async findById(id: string): Promise<User | null> {
    // Try cache first
    const cacheKey = this.cacheService.getUserKey(id);
    const cached = await this.cacheService.get<User>(cacheKey);
    if (cached) return cached;

    const user = await this.userModel.findById(id).exec();
    if (user) {
      await this.cacheUser(user);
    }
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    // Need to explicitly select password for authentication
    return await this.userModel.findOne({ email: email.toLowerCase() }).select('+password').exec();
  }

  async findByUsername(username: string): Promise<User | null> {
    return await this.userModel.findOne({ username }).exec();
  }

  async findByIds(ids: string[]): Promise<User[]> {
    return await this.userModel.find({ _id: { $in: ids } }).exec();
  }

  async update(id: string, updateUserDto: UpdateUserDto): Promise<User> {
    const user = await this.userModel
      .findByIdAndUpdate(id, { $set: updateUserDto }, { new: true })
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Update cache
    await this.cacheUser(user);

    this.logger.log(`User updated: ${id}`);
    return user;
  }

  async updateStatus(id: string, updateStatusDto: UpdateStatusDto): Promise<User> {
    const user = await this.userModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            status: updateStatusDto.status,
            statusMessage: updateStatusDto.statusMessage,
          },
        },
        { new: true },
      )
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Update cache
    await this.cacheUser(user);

    return user;
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(id, { lastLogin: new Date() }).exec();
  }

  async addWorkspace(userId: string, workspaceId: string): Promise<User> {
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $addToSet: { workspaces: new Types.ObjectId(workspaceId) } },
        { new: true },
      )
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.cacheUser(user);
    await this.cacheService.delete(this.cacheService.getUserWorkspacesKey(userId));

    return user;
  }

  async removeWorkspace(userId: string, workspaceId: string): Promise<User> {
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $pull: { workspaces: new Types.ObjectId(workspaceId) } },
        { new: true },
      )
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.cacheUser(user);
    await this.cacheService.delete(this.cacheService.getUserWorkspacesKey(userId));

    return user;
  }

  async searchUsers(query: string, limit: number = 20): Promise<User[]> {
    const safeQuery = escapeRegex(normalizeSearchQuery(query));
    const safeLimit = capSearchLimit(limit);
    return await this.userModel
      .find({
        // Email matches only in full, so search cannot list everyone's address.
        $or: [
          { username: { $regex: safeQuery, $options: 'i' } },
          { fullName: { $regex: safeQuery, $options: 'i' } },
          { email: { $regex: `^${safeQuery}$`, $options: 'i' } },
        ],
        isActive: true,
      })
      .limit(safeLimit)
      .select('-password')
      .exec();
  }

  async delete(id: string): Promise<void> {
    await this.userModel.findByIdAndDelete(id).exec();
    await this.cacheService.delete(this.cacheService.getUserKey(id));
    this.logger.log(`User deleted: ${id}`);
  }

  // Token management methods
  async createEmailVerificationToken(userId: string): Promise<string> {
    // Generate random token
    const token = crypto.randomBytes(32).toString('hex');

    // Hash before storing
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    // Store hash in database
    await this.userModel.updateOne(
      { _id: userId },
      {
        emailVerificationToken: hashedToken,
        emailVerificationExpires: new Date(Date.now() + 3600000), // 1 hour
      },
    );

    this.logger.log(`Email verification token created for user: ${userId}`);

    // Return plain token to send in email
    return token;
  }

  async verifyEmailToken(token: string): Promise<User> {
    // Hash the provided token
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    // Find user with matching hash
    const user = await this.userModel
      .findOne({
        emailVerificationToken: hashedToken,
        emailVerificationExpires: { $gt: new Date() },
      })
      .select('+emailVerificationToken +emailVerificationExpires')
      .exec();

    if (!user) {
      throw new NotFoundException('Invalid or expired verification token');
    }

    return user;
  }

  async createPasswordResetToken(userId: string): Promise<string> {
    // Generate random token
    const token = crypto.randomBytes(32).toString('hex');

    // Hash before storing
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    // Store hash in database
    await this.userModel.updateOne(
      { _id: userId },
      {
        passwordResetToken: hashedToken,
        passwordResetExpires: new Date(Date.now() + 3600000), // 1 hour
      },
    );

    this.logger.log(`Password reset token created for user: ${userId}`);

    // Return plain token to send in email
    return token;
  }

  async verifyPasswordResetToken(token: string): Promise<User> {
    // Hash the provided token
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    // Find user with matching hash
    const user = await this.userModel
      .findOne({
        passwordResetToken: hashedToken,
        passwordResetExpires: { $gt: new Date() },
      })
      .select('+passwordResetToken +passwordResetExpires +password')
      .exec();

    if (!user) {
      throw new NotFoundException('Invalid or expired reset token');
    }

    return user;
  }

  async clearEmailVerificationToken(userId: string): Promise<void> {
    await this.userModel.updateOne(
      { _id: userId },
      {
        $unset: {
          emailVerificationToken: '',
          emailVerificationExpires: '',
        },
      },
    );

    // Invalidate cache
    await this.cacheService.delete(this.cacheService.getUserKey(userId));
  }

  async clearPasswordResetToken(userId: string): Promise<void> {
    await this.userModel.updateOne(
      { _id: userId },
      {
        $unset: {
          passwordResetToken: '',
          passwordResetExpires: '',
        },
      },
    );

    // Invalidate cache
    await this.cacheService.delete(this.cacheService.getUserKey(userId));
  }

  // Helper methods
  private async cacheUser(user: User): Promise<void> {
    const cacheKey = this.cacheService.getUserKey(user._id.toString());
    await this.cacheService.set(cacheKey, await this.sanitizeUser(user), 3600);
  }

  /**
   * What other users may see. Email, bio and timezone are added only for people who share a
   * workspace with the viewer; phone, login times and account internals are never shown.
   */
  publicProfile(
    user: User | Record<string, unknown>,
    viewer?: User | Record<string, unknown> | null,
  ) {
    const u = user as Record<string, any>;
    const profile: Record<string, unknown> = {
      _id: u._id,
      username: u.username,
      fullName: u.fullName,
      avatar: u.avatar ?? null,
      status: u.status,
      statusMessage: u.statusMessage ?? null,
    };
    const ids = (list: unknown) => new Set(((list as unknown[]) || []).map((w) => String(w)));
    const shared = [...ids(u.workspaces)].some((w) => ids((viewer as any)?.workspaces).has(w));
    if (shared || (viewer && String((viewer as any)._id) === String(u._id))) {
      profile.email = u.email;
      profile.bio = u.bio ?? null;
      profile.timezone = u.timezone ?? null;
    }
    return profile;
  }

  async sanitizeUser(user: User | Record<string, unknown>): Promise<Record<string, unknown>> {
    const source = user as User & { toObject?: () => Record<string, unknown> };
    const sanitized =
      typeof source.toObject === 'function'
        ? source.toObject()
        : { ...(user as Record<string, unknown>) };
    delete sanitized.password;
    delete sanitized.passwordResetToken;
    delete sanitized.emailVerificationToken;
    return sanitized;
  }
}
