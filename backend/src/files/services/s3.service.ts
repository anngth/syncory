import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { IFileUploadService, UploadResult } from '../interfaces/file-upload.interface';

@Injectable()
export class S3Service implements IFileUploadService {
  private readonly logger = new Logger(S3Service.name);
  private s3: S3Client;
  private bucket: string;
  private region: string;

  constructor(private configService: ConfigService) {
    this.bucket = this.configService.get<string>('AWS_S3_BUCKET') ?? '';
    this.region = this.configService.get<string>('AWS_S3_REGION', 'us-east-1');

    // AWS SDK v3 (v2 is end-of-life and has an open advisory on region validation).
    this.s3 = new S3Client({
      region: this.region,
      credentials: {
        accessKeyId: this.configService.get<string>('AWS_ACCESS_KEY_ID') ?? '',
        secretAccessKey: this.configService.get<string>('AWS_SECRET_ACCESS_KEY') ?? '',
      },
    });
  }

  async upload(file: Express.Multer.File, folder: string = 'uploads'): Promise<UploadResult> {
    // Same rules as local storage: no path parts or odd characters from the client in the key.
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
    const safeName =
      path
        .basename(file.originalname)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 200) || 'file';
    const fileId = `${safeFolder}/${randomUUID()}-${safeName}`;

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: fileId,
          Body: file.buffer,
          ContentType: file.mimetype,
          ACL: 'public-read',
        }),
      );

      const fileUrl = `https://${this.bucket}.s3.${this.region}.amazonaws.com/${fileId}`;

      this.logger.log(`File uploaded to S3: ${fileId}`);

      return {
        fileId,
        fileName: file.originalname,
        fileUrl,
        fileType: file.mimetype,
        fileSize: file.size,
      };
    } catch (error) {
      this.logger.error(`S3 upload error: ${error.message}`, error.stack);
      throw error;
    }
  }

  async delete(fileId: string): Promise<void> {
    try {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: fileId }));
      this.logger.log(`File deleted from S3: ${fileId}`);
    } catch (error) {
      this.logger.error(`S3 delete error: ${error.message}`, error.stack);
      throw error;
    }
  }

  async getUrl(fileId: string): Promise<string> {
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${fileId}`;
  }
}
