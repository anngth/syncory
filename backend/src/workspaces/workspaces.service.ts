import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Workspace, WorkspaceMemberRole } from './schemas/workspace.schema';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { CacheService } from '../common/services/cache.service';
import { UsersService } from '../users/users.service';
import { refId } from '../common/utils/ref-id.util';

@Injectable()
export class WorkspacesService {
  private readonly logger = new Logger(WorkspacesService.name);

  constructor(
    @InjectModel(Workspace.name) private workspaceModel: Model<Workspace>,
    private cacheService: CacheService,
    private usersService: UsersService,
  ) {}

  async create(createWorkspaceDto: CreateWorkspaceDto, userId: string): Promise<Workspace> {
    // Generate unique slug
    const slug = await this.generateUniqueSlug(createWorkspaceDto.name);

    const workspace = new this.workspaceModel({
      ...createWorkspaceDto,
      slug,
      ownerId: new Types.ObjectId(userId),
      members: [
        {
          userId: new Types.ObjectId(userId),
          role: WorkspaceMemberRole.OWNER,
          joinedAt: new Date(),
        },
      ],
    });

    await workspace.save();

    // Add workspace to user's workspaces
    await this.usersService.addWorkspace(userId, workspace._id.toString());

    // Cache workspace
    await this.invalidateWorkspaceCache(workspace._id.toString());
    await this.invalidateUserWorkspacesCache(userId);

    this.logger.log(`Workspace created: ${workspace.name} by user ${userId}`);
    return workspace;
  }

  async findById(id: string): Promise<Workspace> {
    // Try cache first
    const cacheKey = this.cacheService.getWorkspaceKey(id);
    const cached = await this.cacheService.get<Workspace>(cacheKey);
    if (cached) return cached;

    const workspace = await this.workspaceModel
      .findById(id)
      .populate('members.userId', '-password')
      .exec();

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    await this.cacheWorkspace(workspace);
    return workspace;
  }

  async findBySlug(slug: string): Promise<Workspace> {
    const workspace = await this.workspaceModel
      .findOne({ slug })
      .populate('members.userId', '-password')
      .exec();

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    await this.cacheWorkspace(workspace);
    return workspace;
  }

  async findUserWorkspaces(userId: string): Promise<Workspace[]> {
    // Try cache first
    const cacheKey = this.cacheService.getUserWorkspacesKey(userId);
    const cached = await this.cacheService.get<Workspace[]>(cacheKey);
    if (cached) return cached;

    const workspaces = await this.workspaceModel
      .find({
        'members.userId': new Types.ObjectId(userId),
        isActive: true,
      })
      .populate('members.userId', '-password')
      .sort({ createdAt: -1 })
      .exec();

    // Cache result
    await this.cacheService.set(cacheKey, workspaces, 1800); // 30 minutes

    return workspaces;
  }

  async update(
    id: string,
    updateWorkspaceDto: UpdateWorkspaceDto,
    userId: string,
  ): Promise<Workspace> {
    const workspace = await this.findById(id);

    // Check permissions
    if (!this.isOwnerOrAdmin(workspace, userId)) {
      throw new ForbiddenException('Only workspace owners and admins can update workspace');
    }

    const update: UpdateWorkspaceDto & { slug?: string } = { ...updateWorkspaceDto };
    if (update.name && update.name !== workspace.name) {
      update.slug = await this.generateUniqueSlug(update.name);
    }

    const updatedWorkspace = await this.workspaceModel
      .findByIdAndUpdate(id, { $set: update }, { new: true })
      .populate('members.userId', '-password')
      .exec();

    if (!updatedWorkspace) {
      throw new NotFoundException('Workspace not found');
    }

    // Update cache
    await this.cacheWorkspace(updatedWorkspace);
    await this.invalidateUserWorkspacesCache(userId);

    this.logger.log(`Workspace updated: ${id} by user ${userId}`);
    return updatedWorkspace;
  }

  async addMember(
    workspaceId: string,
    addMemberDto: AddMemberDto,
    requestUserId: string,
  ): Promise<Workspace> {
    const workspace = await this.findDocumentById(workspaceId);

    // Check permissions
    if (!this.isOwnerOrAdmin(workspace, requestUserId)) {
      throw new ForbiddenException('Only workspace owners and admins can add members');
    }

    // Check if user already a member
    const isMember = workspace.members.some((m) => refId(m.userId) === addMemberDto.userId);

    if (isMember) {
      throw new ConflictException('User is already a member');
    }

    // Add member
    workspace.members.push({
      userId: new Types.ObjectId(addMemberDto.userId),
      role: addMemberDto.role || WorkspaceMemberRole.MEMBER,
      joinedAt: new Date(),
    });

    await workspace.save();

    // Add workspace to user's workspaces
    await this.usersService.addWorkspace(addMemberDto.userId, workspaceId);

    // Update cache
    await this.invalidateWorkspaceCache(workspace._id.toString());
    await this.invalidateUserWorkspacesCache(addMemberDto.userId);

    this.logger.log(`Member added to workspace ${workspaceId}: ${addMemberDto.userId}`);
    return workspace;
  }

  async removeMember(
    workspaceId: string,
    userId: string,
    requestUserId: string,
  ): Promise<Workspace> {
    const workspace = await this.findDocumentById(workspaceId);

    // Check if user is owner
    if (refId(workspace.ownerId) === userId) {
      throw new ForbiddenException('Cannot remove workspace owner');
    }

    // Check permissions
    if (!this.isOwnerOrAdmin(workspace, requestUserId) && requestUserId !== userId) {
      throw new ForbiddenException('Insufficient permissions');
    }

    // Remove member
    workspace.members = workspace.members.filter((m) => refId(m.userId) !== userId);

    await workspace.save();

    // Remove workspace from user's workspaces
    await this.usersService.removeWorkspace(userId, workspaceId);

    // Update cache
    await this.invalidateWorkspaceCache(workspace._id.toString());
    await this.invalidateUserWorkspacesCache(userId);

    this.logger.log(`Member removed from workspace ${workspaceId}: ${userId}`);
    return workspace;
  }

  async updateMemberRole(
    workspaceId: string,
    userId: string,
    role: WorkspaceMemberRole,
    requestUserId: string,
  ): Promise<Workspace> {
    const workspace = await this.findDocumentById(workspaceId);

    // Only owner can change roles
    if (refId(workspace.ownerId) !== requestUserId) {
      throw new ForbiddenException('Only workspace owner can change member roles');
    }

    const member = workspace.members.find((m) => refId(m.userId) === userId);
    if (!member) {
      throw new NotFoundException('Member not found');
    }

    member.role = role;
    await workspace.save();

    await this.invalidateWorkspaceCache(workspace._id.toString());

    this.logger.log(`Member role updated in workspace ${workspaceId}: ${userId} -> ${role}`);
    return workspace;
  }

  async delete(id: string, userId: string): Promise<void> {
    const workspace = await this.findById(id);

    // Only owner can delete
    if (refId(workspace.ownerId) !== userId) {
      throw new ForbiddenException('Only workspace owner can delete workspace');
    }

    await this.workspaceModel.findByIdAndDelete(id).exec();

    // Remove from all members' workspaces
    for (const member of workspace.members) {
      await this.usersService.removeWorkspace(refId(member.userId), id);
      await this.invalidateUserWorkspacesCache(refId(member.userId));
    }

    // Clear cache
    await this.cacheService.delete(this.cacheService.getWorkspaceKey(id));

    this.logger.log(`Workspace deleted: ${id} by user ${userId}`);
  }

  // Helper methods

  /** Uncached, unpopulated document, safe to mutate and save(). */
  private async findDocumentById(id: string) {
    const workspace = await this.workspaceModel.findById(id).exec();
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    return workspace;
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    let uniqueSlug = slug;
    let counter = 1;

    while (await this.workspaceModel.findOne({ slug: uniqueSlug })) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    return uniqueSlug;
  }

  private isOwnerOrAdmin(workspace: Workspace, userId: string): boolean {
    if (refId(workspace.ownerId) === userId) return true;

    const member = workspace.members.find((m) => refId(m.userId) === userId);
    return member?.role === WorkspaceMemberRole.ADMIN;
  }

  private async cacheWorkspace(workspace: Workspace): Promise<void> {
    const cacheKey = this.cacheService.getWorkspaceKey(workspace._id.toString());
    await this.cacheService.set(cacheKey, workspace, 3600); // 1 hour
  }

  /** Drop the cached copy after a save: the saved doc is unpopulated, and readers expect member details. */
  private async invalidateWorkspaceCache(workspaceId: string): Promise<void> {
    await this.cacheService.delete(this.cacheService.getWorkspaceKey(workspaceId));
  }

  private async invalidateUserWorkspacesCache(userId: string): Promise<void> {
    await this.cacheService.delete(this.cacheService.getUserWorkspacesKey(userId));
  }

  assertMember(workspace: Workspace, userId: string): void {
    if (!this.isMember(workspace, userId)) {
      throw new ForbiddenException('Not a member of this workspace');
    }
  }

  isMember(workspace: Workspace, userId: string): boolean {
    return workspace.members.some((m) => refId(m.userId) === userId);
  }
}
