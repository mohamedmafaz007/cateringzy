import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApplicationStatus, EventStatus, NotificationType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

const DEFAULT_LEAD_TIME_MINUTES = 60;
const DEFAULT_POLL_INTERVAL_MS = 60 * 1000;
const DEFAULT_TIMEZONE_OFFSET_MINUTES = 330; // IST (+05:30)

@Injectable()
export class ReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderService.name);
  private initialTimeoutHandle: NodeJS.Timeout | null = null;
  private intervalHandle: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;

    const pollIntervalMs = this.getPositiveConfig(
      'app.reminders.pollIntervalMs',
      DEFAULT_POLL_INTERVAL_MS,
    );

    // Trigger an initial check shortly after boot so reminders near the 1-hour mark aren't delayed
    this.initialTimeoutHandle = setTimeout(() => {
      this.processUpcomingEventReminders().catch((err) =>
        this.logger.error(`Initial reminder sweep failed: ${(err as Error).message}`),
      );
    }, 5000);
    this.initialTimeoutHandle.unref();

    this.intervalHandle = setInterval(() => {
      this.processUpcomingEventReminders().catch((err) =>
        this.logger.error(`Reminder sweep failed: ${(err as Error).message}`),
      );
    }, pollIntervalMs);
    this.intervalHandle.unref();
    this.logger.log(
      `Automated 1-hour event reminder scheduler initialized (${Math.round(pollIntervalMs / 1000)}s interval)`,
    );
  }

  onModuleDestroy() {
    if (this.initialTimeoutHandle) {
      clearTimeout(this.initialTimeoutHandle);
      this.initialTimeoutHandle = null;
    }
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  async processUpcomingEventReminders(referenceNow = new Date()): Promise<{
    eventsChecked: number;
    remindersSent: number;
  }> {
    if (this.isRunning) {
      return { eventsChecked: 0, remindersSent: 0 };
    }

    this.isRunning = true;
    let remindersSent = 0;

    try {
      const leadTimeMinutes = this.getPositiveConfig(
        'app.reminders.leadTimeMinutes',
        DEFAULT_LEAD_TIME_MINUTES,
      );
      const leadWindowMs = leadTimeMinutes * 60 * 1000;
      const offsetMinutes = this.getTimezoneOffsetMinutes();

      // Fetch +/-1 day around reference UTC date so timezone offsets around midnight never miss an event
      const windowStart = new Date(
        Date.UTC(
          referenceNow.getUTCFullYear(),
          referenceNow.getUTCMonth(),
          referenceNow.getUTCDate() - 1,
        ),
      );
      const windowEnd = new Date(
        Date.UTC(
          referenceNow.getUTCFullYear(),
          referenceNow.getUTCMonth(),
          referenceNow.getUTCDate() + 2,
        ),
      );

      const candidateEvents = await this.prisma.event.findMany({
        where: {
          deletedAt: null,
          status: { in: [EventStatus.PUBLISHED, EventStatus.PAUSED] },
          eventDate: {
            gte: windowStart,
            lte: windowEnd,
          },
        },
        include: {
          ownerProfile: { select: { userId: true, businessName: true } },
          applications: {
            where: { status: ApplicationStatus.ACCEPTED },
            include: { workerProfile: { select: { userId: true } } },
          },
        },
      });

      let eventsChecked = 0;

      for (const event of candidateEvents) {
        const eventStartUtc = this.computeEventStartUtc(
          event.eventDate,
          event.startTime,
          offsetMinutes,
        );
        if (!eventStartUtc) continue;

        const msUntilStart = eventStartUtc.getTime() - referenceNow.getTime();
        if (msUntilStart <= 0 || msUntilStart > leadWindowMs) {
          continue;
        }

        eventsChecked++;

        const existingNotifications = await this.prisma.notification.findMany({
          where: {
            type: NotificationType.EVENT_REMINDER,
            data: {
              path: ['eventId'],
              equals: event.id,
            },
          },
          select: { userId: true },
        });
        const notifiedUserIds = new Set(existingNotifications.map((n) => n.userId));

        const startTime12h = this.formatTime12h(event.startTime);
        const minutesRemaining = Math.max(1, Math.round(msUntilStart / 60000));
        const timingPhrase =
          minutesRemaining >= 55 ? '1 hour' : `${minutesRemaining} minutes`;
        const title =
          minutesRemaining >= 50 ? 'Event Starting in 1 Hour' : 'Event Starting Soon';

        // Notify all Accepted service workers who have not yet received the 1-hour reminder
        const workerUserIds = Array.from(
          new Set(event.applications.map((a) => a.workerProfile.userId)),
        ).filter((uid) => !notifiedUserIds.has(uid));

        if (workerUserIds.length > 0) {
          await this.notificationsService.sendToUsers({
            userIds: workerUserIds,
            type: NotificationType.EVENT_REMINDER,
            title,
            body: `Reminder: Your confirmed shift for "${event.title}" at ${event.venueName} begins in ${timingPhrase} (${startTime12h}). Please arrive on time!`,
            data: {
              eventId: event.id,
              screen: 'worker_event_details',
              reminderWindow: '1h',
            },
          });
          remindersSent += workerUserIds.length;
        }

        // Notify Owner if not already notified
        if (!notifiedUserIds.has(event.ownerProfile.userId)) {
          await this.notificationsService.sendToUser({
            userId: event.ownerProfile.userId,
            type: NotificationType.EVENT_REMINDER,
            title,
            body: `Reminder: "${event.title}" at ${event.venueName} starts in ${timingPhrase} (${startTime12h}) with ${event.confirmedWorkersCount}/${event.workersRequired} workers confirmed.`,
            data: {
              eventId: event.id,
              screen: 'owner_applications',
              reminderWindow: '1h',
            },
          });
          remindersSent++;
        }
      }

      return { eventsChecked, remindersSent };
    } finally {
      this.isRunning = false;
    }
  }

  private getPositiveConfig(key: string, fallback: number): number {
    const val = this.configService?.get<number>(key);
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : fallback;
  }

  private getTimezoneOffsetMinutes(): number {
    const val = this.configService?.get<number>('app.reminders.eventTimezoneOffsetMinutes');
    return typeof val === 'number' && Number.isFinite(val)
      ? val
      : DEFAULT_TIMEZONE_OFFSET_MINUTES;
  }

  private computeEventStartUtc(
    eventDate: Date,
    startTime: string,
    offsetMinutes: number,
  ): Date | null {
    const match = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim());
    if (!match) return null;
    const hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

    const wallClockAsUtcMs = Date.UTC(
      eventDate.getUTCFullYear(),
      eventDate.getUTCMonth(),
      eventDate.getUTCDate(),
      hours,
      minutes,
      0,
      0,
    );
    return new Date(wallClockAsUtcMs - offsetMinutes * 60 * 1000);
  }

  private formatTime12h(time24: string): string {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
    if (!match) return time24;
    const hour24 = parseInt(match[1], 10);
    const minute = match[2];
    if (hour24 < 0 || hour24 > 23) return time24;
    const period = hour24 >= 12 ? 'PM' : 'AM';
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return `${hour12}:${minute} ${period}`;
  }
}
