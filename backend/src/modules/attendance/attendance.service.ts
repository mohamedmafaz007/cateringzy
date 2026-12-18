import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApplicationStatus, AttendanceStatus, EventStatus, NotificationType } from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BulkMarkAttendanceDto, CompleteEventDto, MarkAttendanceDto } from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  async getEventAttendance(ownerUserId: string, eventId: string) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);

    const records = await this.prisma.eventAttendance.findMany({
      where: { eventId },
      include: {
        workerProfile: {
          include: {
            user: { select: { mobileNumber: true } },
            categoryAssignments: { include: { workerCategory: true } },
          },
        },
        application: { select: { status: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const summary = {
      totalConfirmed: records.length,
      present: records.filter((r) => r.status === AttendanceStatus.PRESENT).length,
      absent: records.filter((r) => r.status === AttendanceStatus.ABSENT).length,
      unmarked: records.filter((r) => r.status === AttendanceStatus.UNMARKED).length,
    };

    return {
      event: {
        id: event.id,
        title: event.title,
        status: event.status,
        eventDate: event.eventDate,
      },
      summary,
      workers: records.map((r) => ({
        attendanceId: r.id,
        applicationId: r.applicationId,
        workerProfileId: r.workerProfileId,
        fullName: r.workerProfile.fullName,
        profileImageUrl: r.workerProfile.profileImageUrl,
        mobileNumber: r.workerProfile.user.mobileNumber,
        categories: r.workerProfile.categoryAssignments.map((a) => a.workerCategory.name),
        status: r.status,
        notes: r.notes,
        markedAt: r.markedAt,
      })),
    };
  }

  async markWorkerAttendance(
    ownerUserId: string,
    eventId: string,
    workerProfileId: string,
    dto: MarkAttendanceDto,
  ) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status === EventStatus.CANCELLED || event.status === EventStatus.COMPLETED) {
      throw new BadRequestException(
        `Cannot mark attendance on a ${event.status.toLowerCase()} event`,
      );
    }

    if (dto.status === AttendanceStatus.UNMARKED) {
      throw new BadRequestException('Attendance must be marked PRESENT or ABSENT');
    }

    const attendance = await this.prisma.eventAttendance.findUnique({
      where: { eventId_workerProfileId: { eventId, workerProfileId } },
      include: { workerProfile: { select: { userId: true } } },
    });
    if (!attendance) {
      throw new NotFoundException('Confirmed worker attendance record not found for this event');
    }

    const updated = await this.prisma.eventAttendance.update({
      where: { id: attendance.id },
      data: {
        status: dto.status,
        notes: dto.notes?.trim() || null,
        markedByUserId: ownerUserId,
        markedAt: new Date(),
      },
    });

    return updated;
  }

  async bulkMarkAttendance(ownerUserId: string, eventId: string, dto: BulkMarkAttendanceDto) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status === EventStatus.CANCELLED || event.status === EventStatus.COMPLETED) {
      throw new BadRequestException(
        `Cannot mark attendance on a ${event.status.toLowerCase()} event`,
      );
    }

    const now = new Date();
    await this.prisma.$transaction(
      dto.items.map((item) =>
        this.prisma.eventAttendance.updateMany({
          where: { eventId, workerProfileId: item.workerProfileId },
          data: {
            status: item.status,
            notes: item.notes?.trim() || null,
            markedByUserId: ownerUserId,
            markedAt: now,
          },
        }),
      ),
    );

    return this.getEventAttendance(ownerUserId, eventId);
  }

  async completeEvent(ownerUserId: string, eventId: string, dto: CompleteEventDto) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);

    if (event.status === EventStatus.COMPLETED) {
      throw new BadRequestException('Event is already completed');
    }
    if (event.status === EventStatus.CANCELLED || event.status === EventStatus.DRAFT) {
      throw new BadRequestException(`Cannot complete an event with status ${event.status}`);
    }

    const unmarkedCount = await this.prisma.eventAttendance.count({
      where: { eventId, status: AttendanceStatus.UNMARKED },
    });

    if (unmarkedCount > 0 && !dto.confirmIncomplete) {
      throw new BadRequestException({
        message: `${unmarkedCount} confirmed worker(s) still have unmarked attendance. Please mark attendance or confirm completion anyway.`,
        unmarkedCount,
        requiresConfirmation: true,
      });
    }

    const acceptedApps = await this.prisma.eventApplication.findMany({
      where: { eventId, status: ApplicationStatus.ACCEPTED },
      include: { workerProfile: { select: { userId: true } } },
    });

    const completedAt = new Date();

    const updatedEvent = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.COMPLETED,
          completedAt,
        },
      });

      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.COMPLETED,
          changedByUserId: ownerUserId,
          reason:
            unmarkedCount > 0
              ? `Completed with ${unmarkedCount} unmarked attendance confirmed by owner`
              : 'Event completed with complete attendance',
        },
      });

      if (acceptedApps.length > 0) {
        await tx.eventApplication.updateMany({
          where: { eventId, status: ApplicationStatus.ACCEPTED },
          data: {
            status: ApplicationStatus.COMPLETED,
            completedAt,
          },
        });

        await tx.applicationStatusHistory.createMany({
          data: acceptedApps.map((app) => ({
            applicationId: app.id,
            fromStatus: ApplicationStatus.ACCEPTED,
            toStatus: ApplicationStatus.COMPLETED,
            changedByUserId: ownerUserId,
            reason: 'Event marked completed by owner',
          })),
        });
      }

      return ev;
    });

    const workerUserIds = acceptedApps.map((a) => a.workerProfile.userId);
    if (workerUserIds.length > 0) {
      await this.notificationsService.sendToUsers({
        userIds: workerUserIds,
        type: NotificationType.EVENT_COMPLETED,
        title: 'Work Marked Completed',
        body: `"${event.title}" has been marked completed. Thank you for your service!`,
        data: { eventId: event.id, screen: 'worker_my_work' },
      });
    }

    await this.auditService.log({
      actorUserId: ownerUserId,
      action: 'EVENT_COMPLETED',
      entityType: 'EVENT',
      entityId: eventId,
      metadata: { unmarkedCount, confirmIncomplete: Boolean(dto.confirmIncomplete) },
    });

    return updatedEvent;
  }

  private async ensureOwnerEvent(ownerUserId: string, eventId: string) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.ownerProfileId !== ownerProfile.id) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }
}
