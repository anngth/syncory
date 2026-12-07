import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileUploadFactory } from './services/file-upload.factory';
import { UploadResult } from './interfaces/file-upload.interface';
import { RedisService } from '../common/services/redis.service';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly maxFileSize: number;
  private readonly allowedMimeTypes: string[];

  constructor(
    private fileUploadFactory: FileUploadFactory,
    private configService: ConfigService,
    private redisService: RedisService,
  ) {
    this.maxFileSize = this.configService.get<number>('MAX_FILE_SIZE', 10485760); // 10MB
    this.allowedMimeTypes = [
      // Images
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',

      // Documents
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      // Text
      'text/plain',
      'text/csv',
      // Archives
      'application/zip',
      'application/x-rar-compressed',
      // Code
      'text/javascript',
      'application/json',

      'text/css',
      // Video
      'video/mp4',
      'video/mpeg',
      'video/webm',
      // Audio
      'audio/mpeg',
      'audio/wav',
      'audio/webm',
    ];
  }

  async uploadFile(
    file: Express.Multer.File,
    folder?: string,
    ownerId?: string,
  ): Promise<UploadResult> {
    this.validateFile(file);

    const uploadService = this.fileUploadFactory.getUploadService();
    const result = await uploadService.upload(file, folder);

    if (ownerId) {
      const stored = await this.redisService.set(`file_owner:${result.fileId}`, ownerId);
      if (!stored) {
        try {
          await uploadService.delete(result.fileId);
        } catch (error) {
          this.logger.error(`Failed to roll back upload ${result.fileId}`, error);
        }
        throw new InternalServerErrorException('Failed to record file owner');
      }
    }

    this.logger.log(`File uploaded: ${result.fileName} (${result.fileId})`);

    return result;
  }

  async uploadFiles(
    files: Express.Multer.File[],
    folder?: string,
    ownerId?: string,
  ): Promise<UploadResult[]> {
    const uploadPromises = files.map((file) => this.uploadFile(file, folder, ownerId));
    return Promise.all(uploadPromises);
  }

  async deleteFile(fileId: string, ownerId: string): Promise<void> {
    const storedOwner = await this.redisService.get(`file_owner:${fileId}`);
    if (!storedOwner || storedOwner !== ownerId) {
      throw new ForbiddenException('Not allowed to delete this file');
    }

    const uploadService = this.fileUploadFactory.getUploadService();
    await uploadService.delete(fileId);
    await this.redisService.del(`file_owner:${fileId}`);

    this.logger.log(`File deleted: ${fileId}`);
  }

  async getFileUrl(fileId: string): Promise<string> {
    const uploadService = this.fileUploadFactory.getUploadService();
    return uploadService.getUrl(fileId);
  }

  private validateFile(file: Express.Multer.File): void {
    // Check file size
    if (file.size > this.maxFileSize) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of ${this.maxFileSize / 1024 / 1024}MB`,
      );
    }

    // Check mime type
    if (!this.allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(`File type ${file.mimetype} is not allowed`);
    }
  }

  getFileType(mimetype: string): 'image' | 'video' | 'audio' | 'document' | 'other' {
    if (mimetype.startsWith('image/')) return 'image';
    if (mimetype.startsWith('video/')) return 'video';
    if (mimetype.startsWith('audio/')) return 'audio';
    if (
      mimetype.includes('pdf') ||
      mimetype.includes('document') ||
      mimetype.includes('sheet') ||
      mimetype.includes('presentation') ||
      mimetype.includes('text')
    ) {
      return 'document';
    }
    return 'other';
  }
}
