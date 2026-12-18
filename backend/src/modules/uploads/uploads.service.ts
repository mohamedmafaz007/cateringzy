import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private s3Client: S3Client | null = null;

  constructor(private readonly configService: ConfigService) {
    const driver = this.configService.get<string>('app.storage.driver');
    const endpoint = this.configService.get<string>('app.storage.s3Endpoint');
    const accessKeyId = this.configService.get<string>('app.storage.s3AccessKeyId');
    const secretAccessKey = this.configService.get<string>('app.storage.s3SecretAccessKey');
    const region = this.configService.get<string>('app.storage.s3Region') || 'auto';

    if (driver === 's3' && accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        region,
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
        credentials: { accessKeyId, secretAccessKey },
      });
    }
  }

  private detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
    if (buffer.length < 12) return null;
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'jpg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return 'png';
    }
    // WEBP: RIFF....WEBP
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'webp';
    }
    return null;
  }

  async uploadImage(
    file: Express.Multer.File,
    folder = 'profiles',
  ): Promise<{ url: string; key: string }> {
    if (!file) {
      throw new BadRequestException('Image file is required');
    }

    const maxSizeBytes =
      (this.configService.get<number>('app.storage.maxFileSizeMb') || 5) * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      throw new BadRequestException('File exceeds maximum allowed size');
    }

    const ext = this.detectImageExtension(file.buffer);
    if (!ext) {
      throw new BadRequestException('Invalid image format. Only JPEG, PNG, and WEBP are allowed.');
    }

    const mimeMap = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };
    const key = `${folder}/${uuidv4()}.${ext}`;
    const driver = this.configService.get<string>('app.storage.driver');
    const bucket = this.configService.get<string>('app.storage.s3Bucket');

    if (driver === 's3' && this.s3Client && bucket) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: mimeMap[ext],
        }),
      );
      const s3PublicUrl = (this.configService.get<string>('app.storage.s3PublicUrl') || '').replace(
        /\/$/,
        '',
      );
      const url = s3PublicUrl
        ? `${s3PublicUrl}/${key}`
        : `https://${bucket}.s3.amazonaws.com/${key}`;
      return { url, key };
    }

    // Persistent local directory fallback (mounted volume in Docker)
    const baseDir = path.resolve(
      this.configService.get<string>('app.storage.localUploadDir') || './uploads',
    );
    const targetDir = path.join(baseDir, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    const filePath = path.join(baseDir, key);
    fs.writeFileSync(filePath, file.buffer);

    const publicBaseUrl = (
      this.configService.get<string>('app.storage.publicBaseUrl') || 'http://localhost:3000'
    ).replace(/\/$/, '');
    const apiPrefix = this.configService.get<string>('app.apiPrefix') || 'api/v1';
    const url = `${publicBaseUrl}/${apiPrefix}/uploads/files/${key}`;
    this.logger.log(`Stored image locally at ${filePath}`);
    return { url, key };
  }

  resolveLocalFilePath(folder: string, filename: string): string {
    const safeFolder = path.basename(folder);
    const safeFile = path.basename(filename);
    const baseDir = path.resolve(
      this.configService.get<string>('app.storage.localUploadDir') || './uploads',
    );
    return path.join(baseDir, safeFolder, safeFile);
  }
}
