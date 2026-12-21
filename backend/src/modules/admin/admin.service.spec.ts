import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountStatus,
  EventStatus,
  NotificationType,
  ReportStatus,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { RedisService } from '../../common/services/redis.service';
import { PrismaService } from '../../prisma/prisma.service';
import { WhatsappVerificationService } from '../auth/whatsapp-verification.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminService } from './admin.service';
import { buildCsvDocument, maskDeviceToken, sanitizeCsvCell, slugifyCategory } from './admin.util';
import { BroadcastAudience, ReportActionTaken } from './dto/admin.dto';

describe('AdminUtil', () => {
  it('escapes spreadsheet formula injection triggers safely', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(sanitizeCsvCell('+919876543210')).toBe(`'+919876543210`);
    expect(sanitizeCsvCell('-100')).toBe(`'-100`);
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe(`'@SUM(A1:A2)`);
    expect(sanitizeCsvCell('Normal Text')).toBe('Normal Text');
    expect(sanitizeCsvCell('Madurai, TN')).toBe('"Madurai, TN"');
  });

  it('builds CSV documents cleanly', () => {
    const csv = buildCsvDocument(
      [
        { header: 'Name', value: (r: { name: string; score: string }) => r.name },
        { header: 'Score', value: (r: { name: string; score: string }) => r.score },
      ],
      [{ name: '=Evil', score: '10' }],
    );
    expect(csv).toBe("Name,Score\r\n'=Evil,10");
  });

  it('slugifies categories and masks device tokens', () => {
    expect(slugifyCategory('Wedding & Reception Gala!')).toBe('wedding-reception-gala');
    expect(maskDeviceToken('abcdef1234567890')).toBe('••••34567890');
    expect(maskDeviceToken('short')).toBe('****');
  });
});

describe('AdminService', () => {
  let service: AdminService;
  let prisma: Record<string, Record<string, jest.Mock> | jest.Mock>;
  let notifications: {
    sendToUser: jest.Mock;
    sendToUsers: jest.Mock;
    isFirebaseConfigured: jest.Mock;
  };
  let audit: { log: jest.Mock };
  let redis: { ping: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      ownerProfile: { update: jest.fn(), groupBy: jest.fn() },
      workerProfile: { update: jest.fn(), groupBy: jest.fn() },
      event: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        groupBy: jest.fn(),
      },
      eventStatusHistory: { create: jest.fn() },
      eventCategory: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      workerCategory: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      eventApplication: { findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
      eventAttendance: { findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
      report: { findMany: jest.fn(), findUnique: jest.fn(), count: jest.fn(), update: jest.fn() },
      accountSession: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      deviceToken: {
        findMany: jest.fn(),
        count: jest.fn(),
        groupBy: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      whatsappVerificationChallenge: { findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
      whatsappWebhookEvent: { findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
      otpVerification: { findMany: jest.fn(), count: jest.fn() },
      notification: { findMany: jest.fn(), count: jest.fn() },
      auditLog: { findMany: jest.fn(), count: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      $transaction: jest.fn((cbOrArr: unknown) =>
        typeof cbOrArr === 'function'
          ? (cbOrArr as (tx: unknown) => Promise<unknown>)(prisma)
          : Promise.all(cbOrArr as Promise<unknown>[]),
      ),
    };

    notifications = {
      sendToUser: jest.fn().mockResolvedValue({}),
      sendToUsers: jest.fn().mockResolvedValue(undefined),
      isFirebaseConfigured: jest.fn().mockReturnValue(true),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    redis = { ping: jest.fn().mockResolvedValue('disabled') };
    const config = {
      get: jest.fn((key: string) => {
        const map: Record<string, unknown> = {
          'app.nodeEnv': 'test',
          'app.redis.enabled': false,
          'app.otp.provider': 'console',
          'app.storage.driver': 'local',
          'app.whatsapp.challengeTtlSeconds': 600,
          'app.whatsapp.retentionHours': 24,
          'app.reminders.leadTimeMinutes': 60,
          'app.reminders.pollIntervalMs': 60000,
        };
        return map[key];
      }),
    } as unknown as ConfigService;
    const whatsapp = {
      isEnabled: jest.fn().mockReturnValue(true),
      getMetrics: jest.fn().mockReturnValue({ challengesStarted: 5 }),
      cleanupExpiredRecords: jest.fn().mockResolvedValue(undefined),
    } as unknown as WhatsappVerificationService;

    service = new AdminService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      audit as unknown as AuditService,
      redis as unknown as RedisService,
      config,
      whatsapp,
    );
  });

  it('prevents suspending an ADMIN account', async () => {
    (prisma.user as Record<string, jest.Mock>).findUnique.mockResolvedValue({
      id: 'admin-2',
      role: UserRole.ADMIN,
      deletedAt: null,
    });

    await expect(
      service.updateUserStatus('admin-1', 'admin-2', { status: AccountStatus.SUSPENDED }),
    ).rejects.toThrow(BadRequestException);
  });

  it('force-cancels an event transactionally, logs history, and notifies owner & workers', async () => {
    (prisma.event as Record<string, jest.Mock>).findUnique.mockResolvedValue({
      id: 'ev-1',
      title: 'Wedding Banquet',
      status: EventStatus.PUBLISHED,
      deletedAt: null,
      ownerProfile: { userId: 'owner-u1' },
      applications: [
        { workerProfile: { userId: 'worker-u1' } },
        { workerProfile: { userId: 'worker-u2' } },
      ],
    });
    (prisma.event as Record<string, jest.Mock>).update.mockResolvedValue({
      id: 'ev-1',
      status: EventStatus.CANCELLED,
    });

    const res = await service.cancelEvent(
      'admin-1',
      'ev-1',
      { reason: 'Policy violation' },
      '127.0.0.1',
    );

    expect(res.status).toBe(EventStatus.CANCELLED);
    expect((prisma.eventStatusHistory as Record<string, jest.Mock>).create).toHaveBeenCalled();
    expect(notifications.sendToUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ['owner-u1', 'worker-u1', 'worker-u2'],
        type: NotificationType.EVENT_CANCELLED,
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADMIN_EVENT_CANCELLED', entityId: 'ev-1' }),
    );
  });

  it('resolves report with atomic user suspension and revokes sessions & tokens', async () => {
    (prisma.report as Record<string, jest.Mock>).findUnique.mockResolvedValue({
      id: 'rep-1',
      targetUserId: 'bad-user',
      targetEventId: null,
      targetUser: { id: 'bad-user', role: UserRole.WORKER },
      targetEvent: null,
      adminNotes: null,
      resolvedByUserId: null,
    });
    (prisma.report as Record<string, jest.Mock>).update.mockResolvedValue({
      id: 'rep-1',
      status: ReportStatus.RESOLVED,
    });

    await service.resolveReport('admin-1', 'rep-1', {
      status: ReportStatus.RESOLVED,
      adminNotes: 'Confirmed spam account',
      actionTaken: ReportActionTaken.SUSPEND_TARGET_USER,
    });

    expect((prisma.user as Record<string, jest.Mock>).update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'bad-user' },
        data: { status: AccountStatus.SUSPENDED },
      }),
    );
    expect((prisma.accountSession as Record<string, jest.Mock>).updateMany).toHaveBeenCalled();
    expect((prisma.deviceToken as Record<string, jest.Mock>).updateMany).toHaveBeenCalled();
    expect(notifications.sendToUser).toHaveBeenCalled();
  });

  it('rejects duplicate event categories', async () => {
    (prisma.eventCategory as Record<string, jest.Mock>).findFirst.mockResolvedValue({
      id: 'cat-1',
    });
    await expect(
      service.createEventCategory('admin-1', { name: 'Wedding Gala' }),
    ).rejects.toThrow(ConflictException);
  });

  it('redacts phone numbers and never exposes hashes in WhatsApp/OTP verification logs', async () => {
    (prisma.whatsappVerificationChallenge as Record<string, jest.Mock>).findMany.mockResolvedValue([
      {
        id: 'wa-1',
        userId: null,
        purpose: 'REGISTER',
        phoneE164: '+919876543210',
        clientIp: '1.2.3.4',
        status: 'VERIFIED',
        lastFailureHint: null,
        matchedMessageId: 'wamid.1',
        expiresAt: new Date(),
        verifiedAt: new Date(),
        consumedAt: null,
        createdAt: new Date(),
      },
    ]);
    (prisma.whatsappVerificationChallenge as Record<string, jest.Mock>).count.mockResolvedValue(1);

    const waRes = await service.getWhatsappChallenges({ page: 1, limit: 20 });
    expect(waRes.items[0].phoneMasked).toBe('+91****10');
    expect(waRes.items[0].phoneE164).toBeUndefined();
    expect(JSON.stringify(waRes)).not.toContain('9876543210');

    (prisma.otpVerification as Record<string, jest.Mock>).findMany.mockResolvedValue([
      {
        id: 'otp-1',
        mobileNumber: '+919811122233',
        purpose: 'REGISTER',
        attempts: 1,
        maxAttempts: 5,
        expiresAt: new Date(),
        verifiedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    (prisma.otpVerification as Record<string, jest.Mock>).count.mockResolvedValue(1);

    const otpRes = await service.getOtpMetadata({ page: 1, limit: 20 });
    expect(otpRes.items[0].phoneMasked).toBe('+91****33');
    expect(otpRes.items[0].mobileNumber).toBeUndefined();
    expect(JSON.stringify(otpRes)).not.toContain('9811122233');
  });

  it('supports dry-run broadcast preview and chunked sending', async () => {
    (prisma.user as Record<string, jest.Mock>).findMany.mockResolvedValue(
      Array.from({ length: 120 }, (_, i) => ({ id: `u-${i}` })),
    );

    const preview = await service.broadcastNotification('admin-1', {
      audience: BroadcastAudience.WORKER,
      title: 'Shift Alert',
      body: 'New weekend events available',
      dryRun: true,
    });
    expect(preview).toEqual({ dryRun: true, recipientCount: 120 });
    expect(notifications.sendToUsers).not.toHaveBeenCalled();

    const sent = await service.broadcastNotification('admin-1', {
      audience: BroadcastAudience.WORKER,
      title: 'Shift Alert',
      body: 'New weekend events available',
      dryRun: false,
    });
    expect(sent).toEqual({ dryRun: false, sentCount: 120 });
    expect(notifications.sendToUsers).toHaveBeenCalledTimes(2);
  });

  it('exports formula-safe CSV and logs ADMIN_DATA_EXPORTED', async () => {
    (prisma.user as Record<string, jest.Mock>).findMany.mockResolvedValue([
      {
        id: 'o-1',
        mobileNumber: '+919876543210',
        email: 'a@b.com',
        status: AccountStatus.ACTIVE,
        isMobileVerified: true,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
        ownerProfile: {
          businessName: '=HYPERLINK("http://evil")',
          fullName: 'Owner',
          city: 'Madurai',
          state: 'TN',
          _count: { events: 2 },
        },
      },
    ]);

    const exp = await service.exportEntityCsv('admin-1', 'owners', '127.0.0.1');
    expect(exp.rowCount).toBe(1);
    expect(exp.csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(exp.csv).toContain('+91****10');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADMIN_DATA_EXPORTED', entityType: 'OWNERS' }),
    );
  });

  it('exposes system health without leaking secrets', async () => {
    const health = await service.getSystemHealth();
    expect(health.status).toBe('ok');
    expect(health.services.firebaseFcm.configured).toBe(true);
    expect(health.services.whatsappVerification.enabled).toBe(true);
    const serialized = JSON.stringify(health).toLowerCase();
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('private_key');
    expect(serialized).not.toContain('password');
  });
});

