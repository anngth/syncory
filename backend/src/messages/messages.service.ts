import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Message, MessageType } from './schemas/message.schema';
import { CreateMessageDto, MAX_MESSAGE_LENGTH } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { AddReactionDto } from './dto/add-reaction.dto';
import { SearchMessagesDto } from './dto/search-messages.dto';
import { PaginationDto, PaginationResult } from '../common/dto/pagination.dto';
import { CacheService } from '../common/services/cache.service';
import { ChannelsService } from '../channels/channels.service';
import { refId } from '../common/utils/ref-id.util';

@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    @InjectModel(Message.name) private messageModel: Model<Message>,
    private cacheService: CacheService,
    private channelsService: ChannelsService,
  ) {}

  async create(createMessageDto: CreateMessageDto, userId: string): Promise<Message> {
    // The socket gateway passes client data straight through, so validate here too.
    const { content, type, attachments, mentions } = createMessageDto;
    if (typeof content !== 'string' || !content.trim() || content.length > MAX_MESSAGE_LENGTH) {
      throw new BadRequestException(`Message must be 1-${MAX_MESSAGE_LENGTH} characters`);
    }
    if (type !== undefined && !Object.values(MessageType).includes(type)) {
      throw new BadRequestException('Invalid message type');
    }
    if (!Types.ObjectId.isValid(createMessageDto.channelId)) {
      throw new BadRequestException('Invalid channel id');
    }
    if (createMessageDto.parentId && !Types.ObjectId.isValid(createMessageDto.parentId)) {
      throw new BadRequestException('Invalid parent id');
    }
    const mentionIds = Array.isArray(mentions)
      ? mentions.filter((id) => Types.ObjectId.isValid(id)).slice(0, 50)
      : [];

    // Posting needs channel membership, even in public channels (same rule as the socket gateway).
    const channel = await this.channelsService.findById(createMessageDto.channelId);
    if (!this.channelsService.isMember(channel, userId)) {
      throw new ForbiddenException('Not a member of this channel');
    }
    if (createMessageDto.parentId) {
      const parent = await this.messageModel.findById(createMessageDto.parentId).exec();
      if (!parent || refId(parent.channelId) !== refId(channel._id)) {
        throw new NotFoundException('Parent message not found in this channel');
      }
    }

    // Only these fields come from the client; pins, reactions, counts and dates are server-owned.
    const message = new this.messageModel({
      content,
      type: type ?? MessageType.TEXT,
      attachments: Array.isArray(attachments) ? attachments.slice(0, 10) : [],
      mentions: mentionIds.map((id) => new Types.ObjectId(id)),
      channelId: new Types.ObjectId(createMessageDto.channelId),
      // Trust the channel's workspace, not the one the client sent.
      workspaceId: new Types.ObjectId(refId(channel.workspaceId)),
      senderId: new Types.ObjectId(userId),
      parentId: createMessageDto.parentId ? new Types.ObjectId(createMessageDto.parentId) : null,
    });

    await message.save();

    // If this is a thread reply, increment parent's thread count
    if (createMessageDto.parentId) {
      await this.messageModel.findByIdAndUpdate(createMessageDto.parentId, {
        $inc: { threadCount: 1 },
      });
    }

    // Invalidate channel messages cache
    await this.invalidateChannelMessagesCache(createMessageDto.channelId);

    this.logger.log(`Message created in channel ${createMessageDto.channelId} by user ${userId}`);

    // Populate and return
    return this.findById(message._id.toString());
  }

  async findById(id: string): Promise<Message> {
    const message = await this.messageModel
      .findById(id)
      .populate('senderId', '-password')
      .populate('reactions.userId', '-password')
      .populate('mentions', '-password')
      .exec();

    if (!message) {
      throw new NotFoundException('Message not found');
    }

    return message;
  }

  async findChannelMessages(
    channelId: string,
    paginationDto: PaginationDto,
    userId: string,
  ): Promise<PaginationResult<Record<string, unknown>>> {
    await this.assertChannelReadable(channelId, userId);
    const { page = 1, limit = 50 } = paginationDto;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      this.messageModel
        .find({
          channelId: new Types.ObjectId(channelId),
          parentId: null, // Only top-level messages
          isDeleted: false,
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('senderId', '-password')
        .populate('reactions.userId', '-password')
        .populate('mentions', '-password')
        .lean()
        .exec(),
      this.messageModel.countDocuments({
        channelId: new Types.ObjectId(channelId),
        parentId: null,
        isDeleted: false,
      }),
    ]);

    return new PaginationResult(
      (messages as Record<string, unknown>[]).reverse(),
      total,
      page,
      limit,
    );
  }

  async findThreadReplies(
    parentId: string,
    paginationDto: PaginationDto,
    userId: string,
  ): Promise<PaginationResult<Message>> {
    const parent = await this.findById(parentId);
    await this.assertChannelReadable(parent.channelId.toString(), userId);
    const { page = 1, limit = 50 } = paginationDto;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      this.messageModel
        .find({
          parentId: new Types.ObjectId(parentId),
          isDeleted: false,
        })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate('senderId', '-password')
        .populate('reactions.userId', '-password')
        .populate('mentions', '-password')
        .exec(),
      this.messageModel.countDocuments({
        parentId: new Types.ObjectId(parentId),
        isDeleted: false,
      }),
    ]);

    return new PaginationResult(messages, total, page, limit);
  }

  async update(id: string, updateMessageDto: UpdateMessageDto, userId: string): Promise<Message> {
    const content = updateMessageDto?.content;
    if (typeof content !== 'string' || !content.trim() || content.length > MAX_MESSAGE_LENGTH) {
      throw new BadRequestException(`Message must be 1-${MAX_MESSAGE_LENGTH} characters`);
    }
    const message = await this.findById(id);

    // Only sender can edit
    if (refId(message.senderId) !== userId) {
      throw new ForbiddenException('Only message sender can edit message');
    }

    const updatedMessage = await this.messageModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            content,
            isEdited: true,
            editedAt: new Date(),
          },
        },
        { new: true },
      )
      .populate('senderId', '-password')
      .populate('reactions.userId', '-password')
      .populate('mentions', '-password')
      .exec();

    await this.invalidateChannelMessagesCache(message.channelId.toString());

    if (!updatedMessage) {
      throw new NotFoundException('Message not found');
    }

    this.logger.log(`Message updated: ${id} by user ${userId}`);
    return updatedMessage;
  }

  /** Returns the id of the channel the message was in. */
  async delete(id: string, userId: string): Promise<string> {
    const message = await this.findById(id);

    // Only sender can delete
    if (refId(message.senderId) !== userId) {
      throw new ForbiddenException('Only message sender can delete message');
    }

    await this.messageModel.findByIdAndUpdate(id, {
      $set: {
        isDeleted: true,
        deletedAt: new Date(),
        content: '[Message deleted]',
      },
    });

    await this.invalidateChannelMessagesCache(message.channelId.toString());

    this.logger.log(`Message deleted: ${id} by user ${userId}`);
    return refId(message.channelId);
  }

  async addReaction(
    messageId: string,
    addReactionDto: AddReactionDto,
    userId: string,
  ): Promise<Message> {
    const message = await this.findById(messageId);
    await this.assertMessageReadable(message, userId);

    // Check if user already reacted with this emoji
    const existingReaction = message.reactions.find(
      (r) => r.emoji === addReactionDto.emoji && refId(r.userId) === userId,
    );

    if (existingReaction) {
      return message; // Already reacted
    }

    message.reactions.push({
      emoji: addReactionDto.emoji,
      userId: new Types.ObjectId(userId),
      createdAt: new Date(),
    });

    await message.save();

    return this.findById(messageId);
  }

  async removeReaction(messageId: string, emoji: string, userId: string): Promise<Message> {
    const message = await this.findById(messageId);
    await this.assertMessageReadable(message, userId);

    message.reactions = message.reactions.filter(
      (r) => !(r.emoji === emoji && refId(r.userId) === userId),
    );

    await message.save();

    return this.findById(messageId);
  }

  async togglePin(messageId: string, userId: string): Promise<Message> {
    const message = await this.findById(messageId);
    // Pinning changes what everyone in the channel sees, so it needs membership, not just read access.
    const channel = await this.channelsService.findById(refId(message.channelId));
    if (!this.channelsService.isMember(channel, userId)) {
      throw new ForbiddenException('Not a member of this channel');
    }

    message.isPinned = !message.isPinned;
    await message.save();

    this.logger.log(`Message pin toggled: ${messageId} by user ${userId}`);

    return this.findById(messageId);
  }

  async searchMessages(
    workspaceId: string,
    searchDto: SearchMessagesDto,
    userId: string,
  ): Promise<PaginationResult<Message>> {
    const { page = 1, limit = 20 } = searchDto;
    const skip = (page - 1) * limit;

    // Checks workspace membership and drops private channels the user is not in.
    const readable = (await this.channelsService.findWorkspaceChannels(workspaceId, userId)).map(
      (c) => refId(c._id),
    );
    const channelIds = searchDto.channelId
      ? readable.filter((id) => id === searchDto.channelId)
      : readable;

    const query: any = {
      workspaceId: new Types.ObjectId(workspaceId),
      channelId: { $in: channelIds.map((id) => new Types.ObjectId(id)) },
      isDeleted: false,
      $text: { $search: searchDto.query },
    };

    if (searchDto.senderId) {
      query.senderId = new Types.ObjectId(searchDto.senderId);
    }

    if (searchDto.startDate || searchDto.endDate) {
      query.createdAt = {};
      if (searchDto.startDate) {
        query.createdAt.$gte = new Date(searchDto.startDate);
      }
      if (searchDto.endDate) {
        query.createdAt.$lte = new Date(searchDto.endDate);
      }
    }

    const [messages, total] = await Promise.all([
      this.messageModel
        .find(query, { score: { $meta: 'textScore' } })
        .sort({ score: { $meta: 'textScore' }, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('senderId', '-password')
        .populate('channelId', 'name')
        .exec(),
      this.messageModel.countDocuments(query),
    ]);

    return new PaginationResult(messages, total, page, limit);
  }

  async getPinnedMessages(channelId: string, userId: string): Promise<Message[]> {
    await this.assertChannelReadable(channelId, userId);
    return await this.messageModel
      .find({
        channelId: new Types.ObjectId(channelId),
        isPinned: true,
        isDeleted: false,
      })
      .sort({ createdAt: -1 })
      .populate('senderId', '-password')
      .populate('reactions.userId', '-password')
      .exec();
  }

  async deleteChannelMessages(channelId: string): Promise<void> {
    this.logger.log(`Deleting all messages in channel: ${channelId}`);

    const result = await this.messageModel.deleteMany({
      channelId: new Types.ObjectId(channelId),
    });

    this.logger.log(`Deleted ${result.deletedCount} messages from channel: ${channelId}`);

    // Invalidate cache
    await this.invalidateChannelMessagesCache(channelId);
  }

  // Helper methods
  async assertMessageReadable(message: Message, userId: string): Promise<void> {
    await this.assertChannelReadable(message.channelId.toString(), userId);
  }

  private async assertChannelReadable(channelId: string, userId: string): Promise<void> {
    const channel = await this.channelsService.findById(channelId);
    await this.channelsService.assertCanRead(channel, userId);
  }

  private async invalidateChannelMessagesCache(channelId: string): Promise<void> {
    await this.cacheService.delete(this.cacheService.getChannelMessagesKey(channelId));
  }
}
