import { BadRequestException } from '@nestjs/common';
import { ApplicationStatus, EventStatus } from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AttendanceService } from './attendance.service';

describe('AttendanceService', () => {
  let service: AttendanceService;
  let prisma: {
    ownerProfile: { findUnique: jest.Mock };
    event: { findFirst: jest.Mock; update: jest.Mock };
    eventAttendance: { count: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    eventApplication: { findMany: jest.Mock; updateMany: jest.Mock };
    eventStatusHistory: { create: jest.Mock };
    applicationStatusHistory: { createMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let notifications: { sendToUsers: jest.Mock };

  beforeEach(() => {
    prisma = {
      ownerProfile: { findUnique: jest.fn() },
      event: { findFirst: jest.fn(), update: jest.fn() },
      eventAttendance: { count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
      eventApplication: { findMany: jest.fn(), updateMany: jest.fn() },
      eventStatusHistory: { create: jest.fn() },
      applicationStatusHistory: { createMany: jest.fn() },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    notifications = { sendToUsers: jest.fn().mockResolvedValue(undefined) };
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    service = new AttendanceService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      audit,
    );
  });

  it('prevents accidental event completion when attendance is unmarked unless confirmed', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      ownerProfileId: 'owner-1',
      status: EventStatus.ONGOING,
      title: 'Wedding',
    });
    prisma.eventAttendance.count.mockResolvedValue(3);

    await expect(
      service.completeEvent('owner-u1', 'event-1', { confirmIncomplete: false }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.event.update).not.toHaveBeenCalled();
  });

  it('completes event and transitions accepted applications when explicitly confirmed', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      ownerProfileId: 'owner-1',
      status: EventStatus.ONGOING,
      title: 'Wedding',
    });
    prisma.eventAttendance.count.mockResolvedValue(1);
    prisma.eventApplication.findMany.mockResolvedValue([
      { id: 'app-1', workerProfile: { userId: 'worker-u1' } },
    ]);
    prisma.event.update.mockResolvedValue({
      id: 'event-1',
      status: EventStatus.COMPLETED,
    });

    const res = await service.completeEvent('owner-u1', 'event-1', {
      confirmIncomplete: true,
    });

    expect(res.status).toBe(EventStatus.COMPLETED);
    expect(prisma.eventApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ApplicationStatus.COMPLETED }),
      }),
    );
    expect(notifications.sendToUsers).toHaveBeenCalled();
  });
});
