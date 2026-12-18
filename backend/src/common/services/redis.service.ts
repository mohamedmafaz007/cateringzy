import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memoryFallback = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly configService: ConfigService) {
    const enabled = this.configService.get<boolean>('app.redis.enabled');
    const url = this.configService.get<string>('app.redis.url');
    if (enabled && url) {
      this.client = new Redis(url, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
      });
      this.client.on('error', (err) => {
        this.logger.warn(`Redis error (falling back safely): ${err.message}`);
      });
      this.client.connect().catch((err) => {
        this.logger.warn(`Redis initial connect failed: ${err.message}`);
      });
    }
  }

  async ping(): Promise<'ok' | 'disabled' | 'error'> {
    if (!this.client) return 'disabled';
    try {
      const res = await this.client.ping();
      return res === 'PONG' ? 'ok' : 'error';
    } catch {
      return 'error';
    }
  }

  async get(key: string): Promise<string | null> {
    if (this.client && this.client.status === 'ready') {
      try {
        return await this.client.get(key);
      } catch {
        // Fallback below
      }
    }
    const entry = this.memoryFallback.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryFallback.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.client && this.client.status === 'ready') {
      try {
        await this.client.set(key, value, 'EX', ttlSeconds);
        return;
      } catch {
        // Fallback below
      }
    }
    this.memoryFallback.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    if (this.client && this.client.status === 'ready') {
      try {
        await this.client.del(key);
      } catch {
        // Ignore
      }
    }
    this.memoryFallback.delete(key);
  }

  /**
   * Distributed fixed-window counter backed by Redis MULTI/INCR/EXPIRE, with
   * an atomic single-process memory fallback when Redis is disabled.
   */
  async incrementRateLimit(
    key: string,
    windowSeconds: number,
  ): Promise<{ count: number; resetInSeconds: number }> {
    if (this.client && this.client.status === 'ready') {
      try {
        const res = await this.client.multi().incr(key).ttl(key).exec();
        const count = Number(res?.[0]?.[1] ?? 1);
        let ttl = Number(res?.[1]?.[1] ?? -1);
        if (ttl < 0) {
          await this.client.expire(key, windowSeconds);
          ttl = windowSeconds;
        }
        return { count, resetInSeconds: ttl };
      } catch {
        // Fallback below
      }
    }

    const now = Date.now();
    const existing = this.memoryFallback.get(key);
    if (!existing || now > existing.expiresAt) {
      this.memoryFallback.set(key, {
        value: '1',
        expiresAt: now + windowSeconds * 1000,
      });
      return { count: 1, resetInSeconds: windowSeconds };
    }
    const nextCount = (parseInt(existing.value, 10) || 0) + 1;
    existing.value = String(nextCount);
    const resetInSeconds = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
    return { count: nextCount, resetInSeconds };
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
