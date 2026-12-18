import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }

  async onModuleInit() {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.$connect();
        this.logger.log('Connected to PostgreSQL (Neon DB)');
        return;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (attempt === maxAttempts) {
          this.logger.error('Failed to connect to PostgreSQL after retries', error);
          throw error;
        }
        this.logger.warn(
          `Neon DB connection attempt ${attempt}/${maxAttempts} failed (${msg}); retrying in 2s...`,
        );
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
