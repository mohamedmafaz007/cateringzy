import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { OtpPurpose, WhatsappVerificationStatus } from '@prisma/client';
import * as crypto from 'crypto';
import * as express from 'express';
import * as request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { AuditService } from '../src/common/services/audit.service';
import { RedisService } from '../src/common/services/redis.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { WhatsappVerificationController } from '../src/modules/auth/whatsapp-verification.controller';
import { WhatsappVerificationService } from '../src/modules/auth/whatsapp-verification.service';
import { WhatsappWebhookController } from '../src/modules/auth/whatsapp-webhook.controller';
import { PrismaService } from '../src/prisma/prisma.service';

describe('WhatsApp Inbound Verification HTTP Integration (e2e)', () => {
  const APP_SECRET = 'e2e_meta_app_secret_123456';
  const VERIFY_TOKEN = 'e2e_meta_verify_token_654321';
  const BUSINESS_NUMBER = '15550001111';
  const PHONE_NUMBER_ID = '1029384756';
  const WABA_ID = '9988776655';

  let app: INestApplication;
  const challenges = new Map<string, any>();
  const webhookEvents = new Map<string, any>();
  const redisCounters = new Map<string, number>();

  const mockPrisma: Record<string, any> = {
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    whatsappVerificationChallenge: {
      create: jest.fn(({ data }: any) => {
        const rec = {
          id: crypto.randomUUID(),
          ...data,
          lastFailureHint: null,
          matchedMessageId: null,
          verifiedAt: null,
          consumedAt: null,
          createdAt: new Date(),
        };
        challenges.set(rec.id, rec);
        return Promise.resolve(rec);
      }),
      findUnique: jest.fn(({ where }: any) => Promise.resolve(challenges.get(where.id) ?? null)),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const c of challenges.values()) {
          if (where.id && c.id !== where.id) continue;
          if (where.codeHash && c.codeHash !== where.codeHash) continue;
          if (where.phoneDigits && c.phoneDigits !== where.phoneDigits) continue;
          if (where.status && c.status !== where.status) continue;
          if (where.expiresAt?.gt && !(c.expiresAt > where.expiresAt.gt)) continue;
          Object.assign(c, data);
          count++;
        }
        return Promise.resolve({ count });
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    whatsappWebhookEvent: {
      createMany: jest.fn(({ data }: any) => {
        let count = 0;
        for (const item of data) {
          if (!webhookEvents.has(item.messageId)) {
            webhookEvents.set(item.messageId, { ...item });
            count++;
          }
        }
        return Promise.resolve({ count });
      }),
      update: jest.fn(({ where, data }: any) => {
        const existing = webhookEvents.get(where.messageId);
        if (existing) Object.assign(existing, data);
        return Promise.resolve(existing);
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn((cb: any) => cb(mockPrisma)),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({})],
      controllers: [WhatsappVerificationController, WhatsappWebhookController],
      providers: [
        JwtStrategy,
        WhatsappVerificationService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              const map: Record<string, unknown> = {
                'app.nodeEnv': 'test',
                'app.jwt.accessSecret': 'e2e_test_secret_key_1234567890',
                'app.whatsapp.enabled': true,
                'app.whatsapp.businessNumber': BUSINESS_NUMBER,
                'app.whatsapp.wabaId': WABA_ID,
                'app.whatsapp.phoneNumberId': PHONE_NUMBER_ID,
                'app.whatsapp.appSecret': APP_SECRET,
                'app.whatsapp.verifyToken': VERIFY_TOKEN,
                'app.whatsapp.challengeTtlSeconds': 600,
                'app.whatsapp.retentionHours': 24,
                'app.whatsapp.startAccountLimit': 5,
                'app.whatsapp.startPhoneLimit': 5,
                'app.whatsapp.startIpLimit': 20,
                'app.whatsapp.pollIpLimitPerMinute': 60,
              };
              return map[key];
            },
          },
        },
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: RedisService,
          useValue: {
            incrementRateLimit: jest.fn((key: string, win: number) => {
              const next = (redisCounters.get(key) ?? 0) + 1;
              redisCounters.set(key, next);
              return Promise.resolve({ count: next, resetInSeconds: win });
            }),
          },
        },
        { provide: AuditService, useValue: { log: jest.fn() } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ bodyParser: false });
    app.use('/webhook/whatsapp', express.raw({ type: '*/*', limit: '1mb' }));
    app.use(express.json({ limit: '1mb' }));
    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'webhook/whatsapp', method: RequestMethod.GET },
        { path: 'webhook/whatsapp', method: RequestMethod.POST },
      ],
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    challenges.clear();
    webhookEvents.clear();
    redisCounters.clear();
  });

  it('GET /webhook/whatsapp returns plain text hub.challenge and rejects bad verify_token', async () => {
    const okRes = await request(app.getHttpServer())
      .get('/webhook/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': VERIFY_TOKEN,
        'hub.challenge': 'challenge_9988',
      })
      .expect(200);
    expect(okRes.text).toBe('challenge_9988');
    expect(okRes.headers['content-type']).toContain('text/plain');

    await request(app.getHttpServer())
      .get('/webhook/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong-token',
        'hub.challenge': 'challenge_9988',
      })
      .expect(403);
  });

  it('runs end-to-end start -> signed raw POST webhook -> authenticated polling and rejects forged signatures & unauthorized polls', async () => {
    const startRes = await request(app.getHttpServer())
      .post('/api/v1/auth/whatsapp/start')
      .send({
        mobileNumber: '9876543210',
        countryCode: 'IN',
        purpose: OtpPurpose.REGISTER,
        consentAccepted: true,
      })
      .expect(200);

    expect(startRes.headers['cache-control']).toBe('no-store');
    const started = startRes.body.data;
    expect(started.phoneE164).toBe('+919876543210');

    // Unauthorized status polling without Bearer token returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/auth/whatsapp/status/${started.id}`)
      .expect(404);

    // Extract command from wa.me URL
    const command = new URL(started.url).searchParams.get('text')!;

    // Forged signature over invalid JSON fails with 403 BEFORE parsing JSON
    await request(app.getHttpServer())
      .post('/webhook/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=' + '0'.repeat(64))
      .send('not-even-json')
      .expect(403);

    // Valid signed Meta webhook payload
    const payloadStr = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: WABA_ID,
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: PHONE_NUMBER_ID },
                messages: [
                  {
                    id: 'wamid.e2e-1',
                    from: '919876543210',
                    type: 'text',
                    text: { body: command },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const sig =
      'sha256=' +
      crypto.createHmac('sha256', APP_SECRET).update(Buffer.from(payloadStr, 'utf8')).digest('hex');

    await request(app.getHttpServer())
      .post('/webhook/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sig)
      .send(payloadStr)
      .expect(200)
      .expect({ ok: true });

    const statusRes = await request(app.getHttpServer())
      .get(`/api/v1/auth/whatsapp/status/${started.id}`)
      .set('Authorization', `Bearer ${started.statusToken}`)
      .expect(200);

    expect(statusRes.headers['cache-control']).toBe('no-store');
    expect(statusRes.body.data.status).toBe('verified');
    expect(challenges.get(started.id).status).toBe(WhatsappVerificationStatus.VERIFIED);
  });
});

