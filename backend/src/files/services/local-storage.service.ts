import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { IFileUploadService, UploadResult } from '../interfaces/file-upload.interface';

@Injectable()
export class LocalStorageService implements IFileUploadService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly uploadDir: string;
  private readonly baseUrl: string;

  constructor(private configService: ConfigService) {
    this.uploadDir = path.join(process.cwd(), 'uploads');
    // Files are served by this backend (see useStaticAssets in main.ts), not by the frontend.
    this.baseUrl =
      this.configService.get<string>('BACKEND_URL') ||
      `http://localhost:${this.configService.get<number>('PORT') || 3001}`;

    // Create uploads directory if it doesn't exist
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  async upload(file: Express.Multer.File, folder: string = 'general'): Promise<UploadResult> {
    // Sanitize folder name to prevent path traversal
    const sanitizedFolder = this.sanitizePath(folder);
    const folderPath = path.join(this.uploadDir, sanitizedFolder);

    // Verify the folder path is within uploadDir
    const realFolderPath = path.resolve(folderPath);
    const realUploadDir = path.resolve(this.uploadDir);
    if (!realFolderPath.startsWith(realUploadDir)) {
      throw new Error('Invalid folder path - path traversal detected');
    }

    // Create folder if it doesn't exist
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
    }

    // Sanitize filename to prevent path traversal
    const sanitizedFilename = this.sanitizePath(file.originalname);
    const fileId = `${randomUUID()}-${sanitizedFilename}`;
    const filePath = path.join(folderPath, fileId);

    // Verify the file path is within uploadDir
    const realFilePath = path.resolve(filePath);
    if (!realFilePath.startsWith(realUploadDir)) {
      throw new Error('Invalid file path - path traversal detected');
    }

    // Write file to disk asynchronously
    await fs.promises.writeFile(filePath, file.buffer);

    const fileUrl = `${this.baseUrl}/uploads/${sanitizedFolder}/${fileId}`;

    this.logger.log(`File uploaded locally: ${filePath}`);

    return {
      fileId: `${sanitizedFolder}/${fileId}`,
      fileName: sanitizedFilename,
      fileUrl,
      fileType: file.mimetype,
      fileSize: file.size,
    };
  }

  async delete(fileId: string): Promise<void> {
    // Sanitize fileId to prevent path traversal
    const sanitizedFileId = this.sanitizePath(fileId);
    const filePath = path.join(this.uploadDir, sanitizedFileId);

    // Verify the file path is within uploadDir
    const realFilePath = path.resolve(filePath);
    const realUploadDir = path.resolve(this.uploadDir);
    if (!realFilePath.startsWith(realUploadDir)) {
      throw new Error('Invalid file path - path traversal detected');
    }

    try {
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        this.logger.log(`File deleted locally: ${filePath}`);
      }
    } catch (error) {
      this.logger.error(`Local delete error: ${error.message}`, error.stack);
      throw error;
    }
  }

  async getUrl(fileId: string): Promise<string> {
    const sanitizedFileId = this.sanitizePath(fileId);
    return `${this.baseUrl}/uploads/${sanitizedFileId}`;
  }

  /**
   * Sanitize path to prevent directory traversal attacks
   * Removes: .., ./, \, and other dangerous characters
   */
  private sanitizePath(input: string): string {
    // Remove null bytes
    let sanitized = input.replace(/\0/g, '');

    // Remove path traversal sequences
    sanitized = sanitized.replace(/\.\./g, '');
    sanitized = sanitized.replace(/\.~~/g, '');
    sanitized = sanitized.replace(/\.\/+/g, '');
    sanitized = sanitized.replace(/\\+/g, '/');

    // Remove leading slashes
    sanitized = sanitized.replace(/^\/+/, '');

    // Normalize path separators to forward slash
    sanitized = sanitized.split(path.sep).join('/');

    // Remove any remaining dangerous characters
    sanitized = sanitized.replace(/[^a-zA-Z0-9._\-\/]/g, '_');

    return sanitized;
  }
}
