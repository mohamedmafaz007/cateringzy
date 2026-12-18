import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose, Prisma, WhatsappVerificationStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { AuditService } from '../../common/services/audit.service';
import { RedisService } from '../../common/services/redis.service';
import { PrismaService } from '../../prisma/prisma.service';
import { WhatsappVerificationService } from './whatsapp-verification.service';

describe('WhatsappVerificationService', () => {
  const APP_SECRET = 'meta_test_app_secret_123456';
  const VERIFY_TOKEN = 'meta_test_verify_token_654321';
  const BUSINESS_NUMBER = '15550001111';
  const PHONE_NUMBER_ID = '1029384756';
  const WABA_ID = '9988776655';

  type ChallengeRecord = {
    id: string;
    pendingSessionId: string;
    sessionTokenHash: string;
    userId: string | null;
    purpose: OtpPurpose;
    phoneE164: string;
    phoneDigits: string;
    codeHash: string;
    statusTokenHash: string;
    clientIp: string;
    status: WhatsappVerificationStatus;
    lastFailureHint: string | null;
    matchedMessageId: string | null;
    expiresAt: Date;
    verifiedAt: Date | null;
    consumedAt: Date | null;
    createdAt: Date;
  };

  let challenges: Map<string, ChallengeRecord>;
  let webhookEvents: Map<string, { messageId: string; outcome: string }>;
  let redisCounters: Map<string, number>;
  let existingUsers: Map<string, { id: string; deletedAt: Date | null }>;
  let prismaTxMock: Prisma.TransactionClient;
  let service: WhatsappVerificationService;

  const signPayload = (body: unknown, secret = APP_SECRET): Buffer => {
    return Buffer.from(JSON.stringify(body), 'utf8');
  };

  const makeSignature = (raw: Buffer, secret = APP_SECRET): string =>
    'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');

  const makeWebhookBody = (opts?: {
    sender?: string | null;
    userId?: string;
    messageId?: string;
    phoneNumberId?: string;
    wabaId?: string;
    body?: string;
    type?: string;
  }) => {
    const msg: Record<string, unknown> = {
      id: opts?.messageId ?? 'wamid.test-1',
      type: opts?.type ?? 'text',
      text: { body: opts?.body ?? '' },
    };
    if (opts?.sender !== null && opts?.sender !== undefined) {
      msg.from = opts.sender;
    } else if (opts?.sender === null) {
      msg.user_id = opts?.userId ?? 'IN.bsuid.12345';
    }
    return {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: opts?.wabaId ?? WABA_ID,
          changes: [
            {
              field: 'messages',
              value: {
                metadata: {
                  phone_number_id: opts?.phoneNumberId ?? PHONE_NUMBER_ID,
                },
                messages: [msg],
              },
            },
          ],
        },
      ],
    };
  };

  beforeEach(() => {
    challenges = new Map();
    webhookEvents = new Map();
    redisCounters = new Map();
    existingUsers = new Map();

    const prismaMock: Record<string, unknown> = {
      user: {
        findUnique: jest.fn(({ where }: { where: { mobileNumber?: string; id?: string } }) => {
          if (where.mobileNumber) {
            return Promise.resolve(existingUsers.get(where.mobileNumber) ?? null);
          }
          return Promise.resolve(null);
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      whatsappVerificationChallenge: {
        create: jest.fn(({ data }: { data: Partial<ChallengeRecord> }) => {
          const rec: ChallengeRecord = {
            id: crypto.randomUUID(),
            pendingSessionId: data.pendingSessionId!,
            sessionTokenHash: data.sessionTokenHash!,
            userId: data.userId ?? null,
            purpose: data.purpose!,
            phoneE164: data.phoneE164!,
            phoneDigits: data.phoneDigits!,
            codeHash: data.codeHash!,
            statusTokenHash: data.statusTokenHash!,
            clientIp: data.clientIp!,
            status: data.status ?? WhatsappVerificationStatus.PENDING,
            lastFailureHint: null,
            matchedMessageId: null,
            expiresAt: data.expiresAt!,
            verifiedAt: null,
            consumedAt: null,
            createdAt: new Date(),
          };
          challenges.set(rec.id, rec);
          return Promise.resolve(rec);
        }),
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(challenges.get(where.id) ?? null),
        ),
        count: jest.fn(
          ({
            where,
          }: {
            where: {
              pendingSessionId?: string;
              phoneE164?: string;
              clientIp?: string;
              createdAt?: { gte: Date };
            };
          }) => {
            const gte = where.createdAt?.gte ?? new Date(0);
            let total = 0;
            for (const c of challenges.values()) {
              if (c.createdAt < gte) continue;
              if (where.pendingSessionId && c.pendingSessionId === where.pendingSessionId) total++;
              if (where.phoneE164 && c.phoneE164 === where.phoneE164) total++;
              if (where.clientIp && c.clientIp === where.clientIp) total++;
            }
            return Promise.resolve(total);
          },
        ),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: {
              id?: string;
              codeHash?: string;
              phoneDigits?: string;
              status?: WhatsappVerificationStatus;
              consumedAt?: null;
              expiresAt?: { gt?: Date; lte?: Date };
            };
            data: Partial<ChallengeRecord>;
          }) => {
            let count = 0;
            for (const c of challenges.values()) {
              if (where.id && c.id !== where.id) continue;
              if (where.codeHash && c.codeHash !== where.codeHash) continue;
              if (where.phoneDigits && c.phoneDigits !== where.phoneDigits) continue;
              if (where.status && c.status !== where.status) continue;
              if (where.consumedAt === null && c.consumedAt !== null) continue;
              if (where.expiresAt?.gt && !(c.expiresAt > where.expiresAt.gt)) continue;
              if (where.expiresAt?.lte && !(c.expiresAt <= where.expiresAt.lte)) continue;
              Object.assign(c, data);
              count++;
            }
            return Promise.resolve({ count });
          },
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      whatsappWebhookEvent: {
        createMany: jest.fn(
          ({ data }: { data: Array<{ messageId: string; outcome: string }> }) => {
            let count = 0;
            for (const item of data) {
              if (!webhookEvents.has(item.messageId)) {
                webhookEvents.set(item.messageId, {
                  messageId: item.messageId,
                  outcome: item.outcome,
                });
                count++;
              }
            }
            return Promise.resolve({ count });
          },
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { messageId: string };
            data: { outcome: string };
          }) => {
            const existing = webhookEvents.get(where.messageId);
            if (existing) existing.outcome = data.outcome;
            return Promise.resolve(existing);
          },
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
        cb(prismaMock),
      ),
    };
    prismaTxMock = prismaMock as unknown as Prisma.TransactionClient;

    const configMock = {
      get: jest.fn((key: string) => {
        const map: Record<string, unknown> = {
          'app.nodeEnv': 'test',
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
      }),
    } as unknown as ConfigService;

    const redisMock = {
      incrementRateLimit: jest.fn((key: string, windowSeconds: number) => {
        const next = (redisCounters.get(key) ?? 0) + 1;
        redisCounters.set(key, next);
        return Promise.resolve({ count: next, resetInSeconds: windowSeconds });
      }),
    } as unknown as RedisService;

    const auditMock = { log: jest.fn() } as unknown as AuditService;

    service = new WhatsappVerificationService(
      prismaMock as unknown as PrismaService,
      configMock,
      redisMock,
      auditMock,
    );
  });

  const extractVerifyCommand = (url: string): string => {
    const parsed = new URL(url);
    return parsed.searchParams.get('text') || '';
  };

  it('verifies GET webhook handshake with matching verify_token and rejects wrong token', () => {
    const res = service.verifyWebhookHandshake('subscribe', VERIFY_TOKEN, '123456789');
    expect(res).toBe('123456789');

    expect(() =>
      service.verifyWebhookHandshake('subscribe', 'wrong_token', '123456789'),
    ).toThrow(ForbiddenException);
  });

  it('handles valid sender match, authenticated polling, deduplication, and single-use consumption', async () => {
    const started = await service.startChallenge(
      {
        mobileNumber: '9876543210',
        countryCode: 'IN',
        purpose: OtpPurpose.REGISTER,
      },
      '203.0.113.10',
    );

    expect(started.phoneE164).toBe('+919876543210');
    const command = extractVerifyCommand(started.url);
    expect(command).toMatch(/^VERIFY [a-f0-9]{32}$/);

    // Initially pending
    const before = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.10',
    );
    expect(before.status).toBe('pending');

    // Deliver signed Meta webhook with matching E.164 digits
    const raw = signPayload(makeWebhookBody({ sender: '919876543210', body: command }));
    await expect(
      service.handleWebhookPayload(raw, makeSignature(raw)),
    ).resolves.toEqual({ ok: true });

    const after = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.10',
    );
    expect(after.status).toBe('verified');

    // Replay same message ID -> deduplicated cleanly
    await service.handleWebhookPayload(raw, makeSignature(raw));
    expect(webhookEvents.size).toBe(1);

    // Wrong session token must NOT consume the challenge
    await expect(
      service.consumeVerifiedChallengeTx(prismaTxMock, {
        challengeId: started.id,
        sessionToken: 'wrong-session-token',
        purpose: OtpPurpose.REGISTER,
        expectedPhoneE164: '+919876543210',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Valid session consumes once; second attempt fails replay check
    await service.consumeVerifiedChallengeTx(prismaTxMock, {
      challengeId: started.id,
      sessionToken: started.sessionToken,
      purpose: OtpPurpose.REGISTER,
      expectedPhoneE164: '+919876543210',
      consumedByUserId: 'user-new-1',
    });

    await expect(
      service.consumeVerifiedChallengeTx(prismaTxMock, {
        challengeId: started.id,
        sessionToken: started.sessionToken,
        purpose: OtpPurpose.REGISTER,
        expectedPhoneE164: '+919876543210',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects wrong sender phone and hints mismatch while remaining pending', async () => {
    const started = await service.startChallenge(
      { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
      '203.0.113.11',
    );
    const command = extractVerifyCommand(started.url);

    const raw = signPayload(makeWebhookBody({ sender: '919876543211', body: command }));
    await service.handleWebhookPayload(raw, makeSignature(raw));

    const status = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.11',
    );
    expect(status.status).toBe('pending');
    expect(status.hint).toBe('sender_mismatch');
    expect(status.fallbackAvailable).toBe(true);
  });

  it('never verifies hidden sender (BSUID only) or phone typed inside text body', async () => {
    const started = await service.startChallenge(
      { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
      '203.0.113.12',
    );
    const command = extractVerifyCommand(started.url);

    // 1. Missing `from` with BSUID `user_id`
    const bsuidRaw = signPayload(
      makeWebhookBody({ sender: null, userId: 'IN.999999', messageId: 'm-bsuid', body: command }),
    );
    await service.handleWebhookPayload(bsuidRaw, makeSignature(bsuidRaw));

    const status1 = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.12',
    );
    expect(status1.status).toBe('pending');
    expect(status1.hint).toBe('sender_hidden');

    // 2. User manually injects phone inside message body when `from` is hidden
    const injectedRaw = signPayload(
      makeWebhookBody({
        sender: null,
        messageId: 'm-inject',
        body: `${command} +919876543210`,
      }),
    );
    await service.handleWebhookPayload(injectedRaw, makeSignature(injectedRaw));

    const status2 = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.12',
    );
    expect(status2.status).toBe('pending');
  });

  it('ignores webhook destined for wrong phone_number_id or WABA id', async () => {
    const started = await service.startChallenge(
      { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
      '203.0.113.13',
    );
    const command = extractVerifyCommand(started.url);

    const wrongPhoneRaw = signPayload(
      makeWebhookBody({ sender: '919876543210', phoneNumberId: 'other-phone-id', body: command }),
    );
    await service.handleWebhookPayload(wrongPhoneRaw, makeSignature(wrongPhoneRaw));

    const wrongWabaRaw = signPayload(
      makeWebhookBody({ sender: '919876543210', wabaId: 'other-waba', body: command }),
    );
    await service.handleWebhookPayload(wrongWabaRaw, makeSignature(wrongWabaRaw));

    const status = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.13',
    );
    expect(status.status).toBe('pending');
  });

  it('ignores expired challenge and reports expired on status poll', async () => {
    const started = await service.startChallenge(
      { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
      '203.0.113.14',
    );
    const command = extractVerifyCommand(started.url);

    const rec = challenges.get(started.id)!;
    rec.expiresAt = new Date(Date.now() - 1000);

    const raw = signPayload(makeWebhookBody({ sender: '919876543210', body: command }));
    await service.handleWebhookPayload(raw, makeSignature(raw));

    const status = await service.getChallengeStatus(
      started.id,
      `Bearer ${started.statusToken}`,
      '203.0.113.14',
    );
    expect(status.status).toBe('expired');
  });

  it('rejects forged or missing webhook X-Hub-Signature-256 and oversized payloads before parsing', async () => {
    const raw = signPayload(makeWebhookBody({ sender: '919876543210', body: 'VERIFY ' + 'a'.repeat(32) }));
    await expect(
      service.handleWebhookPayload(raw, makeSignature(raw, 'wrong_secret')),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.handleWebhookPayload(raw, undefined)).rejects.toThrow(
      ForbiddenException,
    );

    const oversized = Buffer.alloc(1024 * 1024 + 5, 65);
    await expect(
      service.handleWebhookPayload(oversized, makeSignature(oversized)),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('rejects unauthorized or wrong-token status polling with 404 NotFoundException', async () => {
    const started = await service.startChallenge(
      { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
      '203.0.113.15',
    );

    await expect(
      service.getChallengeStatus(started.id, undefined, '203.0.113.15'),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.getChallengeStatus(started.id, 'Bearer forged-token', '203.0.113.15'),
    ).rejects.toThrow(NotFoundException);
  });

  it('enforces distributed rate limits on start by phone, account/session, IP, and status polling', async () => {
    // 5 allowed per phone per hour -> 6th fails with 429
    for (let i = 0; i < 5; i++) {
      await service.startChallenge(
        {
          mobileNumber: '+919876543210',
          purpose: OtpPurpose.REGISTER,
          pendingSessionId: `sess-${i}`,
        },
        `203.0.114.${i}`,
      );
    }

    await expect(
      service.startChallenge(
        {
          mobileNumber: '+919876543210',
          purpose: OtpPurpose.REGISTER,
          pendingSessionId: 'sess-6',
        },
        '203.0.114.99',
      ),
    ).rejects.toThrow(HttpException);

    // Same account/session limit across different phone numbers
    for (let i = 1; i <= 5; i++) {
      await service.startChallenge(
        {
          mobileNumber: `+91987654320${i}`,
          purpose: OtpPurpose.REGISTER,
          pendingSessionId: 'shared-account-session',
        },
        `203.0.115.${i}`,
      );
    }
    await expect(
      service.startChallenge(
        {
          mobileNumber: '+919876543209',
          purpose: OtpPurpose.REGISTER,
          pendingSessionId: 'shared-account-session',
        },
        '203.0.115.99',
      ),
    ).rejects.toThrow(HttpException);

    // Polling limit (60/min)
    const started = await service.startChallenge(
      { mobileNumber: '+919876549999', purpose: OtpPurpose.REGISTER },
      '203.0.116.1',
    );
    for (let i = 0; i < 60; i++) {
      await service.getChallengeStatus(
        started.id,
        `Bearer ${started.statusToken}`,
        '203.0.116.1',
      );
    }
    await expect(
      service.getChallengeStatus(
        started.id,
        `Bearer ${started.statusToken}`,
        '203.0.116.1',
      ),
    ).rejects.toThrow(HttpException);
  });

  it('rejects duplicate mobile numbers during REGISTER start', async () => {
    existingUsers.set('+919876543210', { id: 'existing-1', deletedAt: null });
    await expect(
      service.startChallenge(
        { mobileNumber: '+919876543210', purpose: OtpPurpose.REGISTER },
        '203.0.117.1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
