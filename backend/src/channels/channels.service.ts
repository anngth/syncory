import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Channel, ChannelType } from './schemas/channel.schema';
import { CreateChannelDto } from './dto/create-channel.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';
import { CacheService } from '../common/services/cache.service';
import { refId } from '../common/utils/ref-id.util';
import { Workspace } from '../workspaces/schemas/workspace.schema';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    @InjectModel(Channel.name) private channelModel: Model<Channel>,
    @InjectModel(Workspace.name) private workspaceModel: Model<Workspace>,
    private cacheService: CacheService,
  ) {}

  async create(createChannelDto: CreateChannelDto, userId: string): Promise<Channel> {
    await this.assertWorkspaceMember(createChannelDto.workspaceId, userId);

    // Check if channel name already exists in workspace
    const existing = await this.channelModel.findOne({
      workspaceId: new Types.ObjectId(createChannelDto.workspaceId),
      name: createChannelDto.name,
    });

    if (existing) {
      throw new ConflictException('Channel with this name already exists in workspace');
    }

    const channel = new this.channelModel({
      ...createChannelDto,
      workspaceId: new Types.ObjectId(createChannelDto.workspaceId),
      createdBy: new Types.ObjectId(userId),
      members: [
        {
          userId: new Types.ObjectId(userId),
          joinedAt: new Date(),
        },
      ],
    });

    await channel.save();

    // Cache channel
    await this.cacheChannel(channel);
    await this.invalidateWorkspaceChannelsCache(createChannelDto.workspaceId);

    this.logger.log(
      `Channel created: ${channel.name} in workspace ${createChannelDto.workspaceId}`,
    );
    return channel;
  }

  async findById(id: string): Promise<Channel> {
    // Try cache first
    const cacheKey = this.cacheService.getChannelKey(id);
    const cached = await this.cacheService.get<Channel>(cacheKey);
    if (cached) return cached;

    const channel = await this.channelModel
      .findById(id)
      .populate('members.userId', '-password')
      .populate('createdBy', '-password')
      .exec();

    if (!channel) {
      throw new NotFoundException('Channel not found');
    }

    await this.cacheChannel(channel);
    return channel;
  }

  async findWorkspaceChannels(workspaceId: string, userId: string): Promise<Channel[]> {
    await this.assertWorkspaceMember(workspaceId, userId);

    // Try cache first
    const cacheKey = this.cacheService.getWorkspaceChannelsKey(workspaceId);
    const cached = await this.cacheService.get<Channel[]>(cacheKey);
    if (cached) {
      // Filter by user access
      return this.filterChannelsByAccess(cached, userId);
    }

    const channels = await this.channelModel
      .find({
        workspaceId: new Types.ObjectId(workspaceId),
        isArchived: false,
      })
      .populate('members.userId', '-password')
      .populate('createdBy', '-password')
      .sort({ createdAt: 1 })
      .exec();

    // Cache result
    await this.cacheService.set(cacheKey, channels, 1800); // 30 minutes

    return this.filterChannelsByAccess(channels, userId);
  }

  async findUserChannels(workspaceId: string, userId: string): Promise<Channel[]> {
    await this.assertWorkspaceMember(workspaceId, userId);

    return await this.channelModel
      .find({
        workspaceId: new Types.ObjectId(workspaceId),
        'members.userId': new Types.ObjectId(userId),
        isArchived: false,
      })
      .populate('members.userId', '-password')
      .populate('createdBy', '-password')
      .sort({ createdAt: 1 })
      .exec();
  }

  async findDirectChannel(
    workspaceId: string,
    user1Id: string,
    user2Id: string,
  ): Promise<Channel | null> {
    await this.assertWorkspaceMember(workspaceId, user1Id);

    return await this.channelModel
      .findOne({
        workspaceId: new Types.ObjectId(workspaceId),
        type: ChannelType.DIRECT,
        $and: [
          { 'members.userId': new Types.ObjectId(user1Id) },
          { 'members.userId': new Types.ObjectId(user2Id) },
        ],
      })
      .populate('members.userId', '-password')
      .exec();
  }

  async update(id: string, updateChannelDto: UpdateChannelDto, userId: string): Promise<Channel> {
    const channel = await this.findById(id);

    // Check permissions (creator or workspace admin)
    if (refId(channel.createdBy) !== userId) {
      throw new ForbiddenException('Only channel creator can update channel');
    }

    const updatedChannel = await this.channelModel
      .findByIdAndUpdate(id, { $set: updateChannelDto }, { new: true })
      .populate('members.userId', '-password')
      .populate('createdBy', '-password')
      .exec();

    if (!updatedChannel) {
      throw new NotFoundException('Channel not found');
    }

    // Update cache
    await this.cacheChannel(updatedChannel);
    await this.invalidateWorkspaceChannelsCache(channel.workspaceId.toString());

    this.logger.log(`Channel updated: ${id} by user ${userId}`);
    return updatedChannel;
  }

  async addMember(channelId: string, userId: string, requestUserId: string): Promise<Channel> {
    const channel = await this.findDocumentById(channelId);
    const workspaceId = refId(channel.workspaceId);
    await this.assertWorkspaceMember(workspaceId, requestUserId);
    await this.assertWorkspaceMember(workspaceId, userId);

    // Check if already a member
    const isMember = channel.members.some((m) => this.memberId(m) === userId);
    if (isMember) {
      throw new ConflictException('User is already a member');
    }

    // For private channels, only members can add others
    if (channel.type === ChannelType.PRIVATE) {
      const isRequesterMember = channel.members.some((m) => this.memberId(m) === requestUserId);
      if (!isRequesterMember) {
        throw new ForbiddenException('Only channel members can add others');
      }
    }

    channel.members.push({
      userId: new Types.ObjectId(userId),
      joinedAt: new Date(),
    });

    await channel.save();

    // Update cache
    await this.cacheChannel(channel);
    await this.invalidateWorkspaceChannelsCache(workspaceId);

    this.logger.log(`Member added to channel ${channelId}: ${userId}`);
    return channel;
  }

  async removeMember(channelId: string, userId: string, requestUserId: string): Promise<Channel> {
    const channel = await this.findDocumentById(channelId);

    // Users can remove themselves, or creator can remove others
    if (userId !== requestUserId && refId(channel.createdBy) !== requestUserId) {
      throw new ForbiddenException('Insufficient permissions');
    }

    channel.members = channel.members.filter((m) => this.memberId(m) !== userId);
    await channel.save();

    // Update cache
    await this.cacheChannel(channel);
    await this.invalidateWorkspaceChannelsCache(refId(channel.workspaceId));

    this.logger.log(`Member removed from channel ${channelId}: ${userId}`);
    return channel;
  }

  async updateLastRead(channelId: string, userId: string): Promise<void> {
    const channel = await this.channelModel.findById(channelId);
    if (!channel) return;

    const member = channel.members.find((m) => this.memberId(m) === userId);
    if (member) {
      member.lastRead = new Date();
      await channel.save();
      await this.cacheChannel(channel);
    }
  }

  async archive(channelId: string, userId: string): Promise<Channel> {
    const channel = await this.findDocumentById(channelId);

    // Check permissions
    if (refId(channel.createdBy) !== userId) {
      throw new ForbiddenException('Only channel creator can archive channel');
    }

    channel.isArchived = true;
    await channel.save();

    // Update cache
    await this.cacheChannel(channel);
    await this.invalidateWorkspaceChannelsCache(channel.workspaceId.toString());

    this.logger.log(`Channel archived: ${channelId} by user ${userId}`);
    return channel;
  }

  async unarchive(channelId: string, userId: string): Promise<Channel> {
    const channel = await this.findDocumentById(channelId);

    // Check permissions
    if (refId(channel.createdBy) !== userId) {
      throw new ForbiddenException('Only channel creator can unarchive channel');
    }

    channel.isArchived = false;
    await channel.save();

    // Update cache
    await this.cacheChannel(channel);
    await this.invalidateWorkspaceChannelsCache(channel.workspaceId.toString());

    this.logger.log(`Channel unarchived: ${channelId} by user ${userId}`);
    return channel;
  }

  async delete(id: string, userId: string): Promise<void> {
    const channel = await this.findById(id);

    // Only creator can delete
    if (refId(channel.createdBy) !== userId) {
      throw new ForbiddenException('Only channel creator can delete channel');
    }

    // 1. Delete channel from database
    await this.channelModel.findByIdAndDelete(id).exec();

    // 2. Clear all caches
    await this.cacheService.delete(this.cacheService.getChannelKey(id));
    await this.cacheService.delete(`channel:${id}:messages:*`);
    await this.invalidateWorkspaceChannelsCache(channel.workspaceId.toString());

    this.logger.log(`Channel deleted: ${id} by user ${userId}`);
  }

  async deleteChannelWithCleanup(
    id: string,
    userId: string,
    chatGateway: any,
    typingGateway: any,
    messagesService: any,
  ): Promise<void> {
    const channel = await this.findById(id);

    // Only creator can delete
    if (refId(channel.createdBy) !== userId) {
      throw new ForbiddenException('Only channel creator can delete channel');
    }

    this.logger.log(`Starting channel deletion with full cleanup: ${id}`);

    // 1. Notify all WebSocket clients
    if (chatGateway && chatGateway.sendChannelDeleted) {
      chatGateway.sendChannelDeleted(id);
    }

    // 2. Force disconnect all users from rooms
    if (chatGateway && chatGateway.closeChannelRooms) {
      await chatGateway.closeChannelRooms(id);
    }

    // 3. Cleanup typing gateway
    if (typingGateway && typingGateway.cleanupChannel) {
      await typingGateway.cleanupChannel(id);
    }

    // 4. Delete all messages in channel
    if (messagesService && messagesService.deleteChannelMessages) {
      await messagesService.deleteChannelMessages(id);
    }

    // 5. Delete channel from database
    await this.channelModel.findByIdAndDelete(id).exec();

    // 6. Clear all caches
    await this.cacheService.delete(this.cacheService.getChannelKey(id));
    await this.cacheService.delete(`channel:${id}:messages:*`);

    // Clear typing users cache
    const typingKey = this.cacheService.getTypingUsersKey(id);
    await this.cacheService.delete(typingKey);

    await this.invalidateWorkspaceChannelsCache(channel.workspaceId.toString());

    this.logger.log(`Channel fully deleted with cleanup: ${id}`);
  }

  // Helper methods

  /** Uncached, unpopulated document, safe to mutate and save(). */
  private async findDocumentById(id: string) {
    const channel = await this.channelModel.findById(id).exec();
    if (!channel) {
      throw new NotFoundException('Channel not found');
    }
    return channel;
  }

  private filterChannelsByAccess(channels: Channel[], userId: string): Channel[] {
    return channels.filter((channel) => {
      if (channel.type === ChannelType.PUBLIC) return true;
      return channel.members.some((m) => this.memberId(m) === userId);
    });
  }

  private async cacheChannel(channel: Channel): Promise<void> {
    const cacheKey = this.cacheService.getChannelKey(channel._id.toString());
    await this.cacheService.set(cacheKey, channel, 3600); // 1 hour
  }

  private async invalidateWorkspaceChannelsCache(workspaceId: string): Promise<void> {
    await this.cacheService.delete(this.cacheService.getWorkspaceChannelsKey(workspaceId));
  }

  isMember(channel: Channel, userId: string): boolean {
    return channel.members.some((member) => this.memberId(member) === userId);
  }

  /**
   * Public channels are readable without membership.
   * Private, direct, and group channels require membership.
   * Member ids may be a raw ObjectId or a populated user.
   */
  async assertCanRead(channel: Channel, userId: string): Promise<void> {
    if (channel.type === ChannelType.PUBLIC) {
      // Public means public inside the workspace, not to every account.
      await this.assertWorkspaceMember(refId(channel.workspaceId), userId);
      return;
    }
    if (!this.isMember(channel, userId)) {
      throw new ForbiddenException('Not allowed to read this channel');
    }
  }

  async assertWorkspaceMember(workspaceId: string, userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(workspaceId) || !Types.ObjectId.isValid(userId)) {
      throw new ForbiddenException('Not a member of this workspace');
    }
    const found = await this.workspaceModel
      .exists({
        _id: new Types.ObjectId(workspaceId),
        'members.userId': new Types.ObjectId(userId),
      })
      .exec();
    if (!found) {
      throw new ForbiddenException('Not a member of this workspace');
    }
  }

  private memberId(member: { userId: unknown }): string {
    return refId(member.userId);
  }
}
