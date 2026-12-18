import { EventStatus, NotificationType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { ReminderService } from './reminder.service';

describe('ReminderService', () => {
  let service: ReminderService;
  let prisma: {
    event: { findMany: jest.Mock };
    notification: { findMany: jest.Mock };
  };
  let notifications: {
    sendToUser: jest.Mock;
    sendToUsers: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      event: { findMany: jest.fn() },
      notification: { findMany: jest.fn() },
    };
    notifications = {
      sendToUser: jest.fn().mockResolvedValue({ id: 'n1' }),
      sendToUsers: jest.fn().mockResolvedValue(undefined),
    };
    service = new ReminderService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
    );
  });

  const sampleEvent = {
    id: 'ev-1',
    title: 'Wedding Banquet',
    eventDate: new Date('2026-12-18T00:00:00.000Z'),
    startTime: '17:00', // 5:00 PM IST -> 11:30:00.000Z
    venueName: 'Palace Grounds',
    workersRequired: 10,
    confirmedWorkersCount: 2,
    status: EventStatus.PUBLISHED,
    ownerProfile: { userId: 'owner-u1', businessName: 'Royal' },
    applications: [
      { workerProfile: { userId: 'worker-u1' } },
      { workerProfile: { userId: 'worker-u2' } },
    ],
  };

  it('dispatches 1-hour-before EVENT_REMINDER to accepted workers and owner with 12h time', async () => {
    prisma.event.findMany.mockResolvedValue([sampleEvent]);
    prisma.notification.findMany.mockResolvedValue([]);

    // 2026-12-18 16:02 IST (58 minutes before 17:00 IST) = 10:32:00Z
    const res = await service.processUpcomingEventReminders(new Date('2026-12-18T10:32:00.000Z'));

    expect(res.eventsChecked).toBe(1);
    expect(res.remindersSent).toBe(3);
    expect(notifications.sendToUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ['worker-u1', 'worker-u2'],
        type: NotificationType.EVENT_REMINDER,
        title: 'Event Starting in 1 Hour',
        body: expect.stringContaining('5:00 PM'),
        data: expect.objectContaining({
          eventId: 'ev-1',
          screen: 'worker_event_details',
          reminderWindow: '1h',
        }),
      }),
    );
    expect(notifications.sendToUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-u1',
        type: NotificationType.EVENT_REMINDER,
        title: 'Event Starting in 1 Hour',
        body: expect.stringContaining('5:00 PM'),
      }),
    );
  });

  it('does not send reminder more than 1 hour before start or after event has started', async () => {
    prisma.event.findMany.mockResolvedValue([sampleEvent]);

    // 2026-12-18 15:30 IST (90 minutes before 17:00 IST) = 10:00:00Z
    const tooEarly = await service.processUpcomingEventReminders(new Date('2026-12-18T10:00:00.000Z'));
    expect(tooEarly.eventsChecked).toBe(0);
    expect(tooEarly.remindersSent).toBe(0);

    // 2026-12-18 17:05 IST (5 minutes after 17:00 IST start) = 11:35:00Z
    const alreadyStarted = await service.processUpcomingEventReminders(
      new Date('2026-12-18T11:35:00.000Z'),
    );
    expect(alreadyStarted.eventsChecked).toBe(0);
    expect(alreadyStarted.remindersSent).toBe(0);
    expect(notifications.sendToUsers).not.toHaveBeenCalled();
    expect(notifications.sendToUser).not.toHaveBeenCalled();
  });

  it('skips already-notified users and notifies newly accepted workers within the 1h window', async () => {
    prisma.event.findMany.mockResolvedValue([sampleEvent]);
    // owner-u1 and worker-u1 already got notified; worker-u2 was newly accepted
    prisma.notification.findMany.mockResolvedValue([
      { userId: 'owner-u1' },
      { userId: 'worker-u1' },
    ]);

    const res = await service.processUpcomingEventReminders(new Date('2026-12-18T10:45:00.000Z'));

    expect(res.eventsChecked).toBe(1);
    expect(res.remindersSent).toBe(1);
    expect(notifications.sendToUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ['worker-u2'],
        type: NotificationType.EVENT_REMINDER,
      }),
    );
    expect(notifications.sendToUser).not.toHaveBeenCalled();
  });
});
