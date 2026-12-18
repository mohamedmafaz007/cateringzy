import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApplicationStatus, AttendanceStatus, EventStatus, NotificationType } from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ApplyEventDto,
  CancelAcceptedApplicationDto,
  EventApplicationsQueryDto,
  MyWorkQueryDto,
  RejectApplicationDto,
  WithdrawApplicationDto,
} from './dto/applications.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  async applyForEvent(workerUserId: string, eventId: string, dto: ApplyEventDto) {
    const worker = await this.prisma.workerProfile.findUnique({
      where: { userId: workerUserId },
      include: { user: true },
    });
    if (!worker) {
      throw new NotFoundException('Worker profile not found');
    }

    if (!worker.fullName?.trim() || !worker.currentLocation?.trim() || !worker.address?.trim()) {
      throw new BadRequestException(
        'Please complete your worker profile (name, location, and address) before applying',
      );
    }

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        ownerProfile: true,
        roleRequirements: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (event.status !== EventStatus.PUBLISHED) {
      throw new BadRequestException('This event is not currently accepting applications');
    }

    if (event.applicationClosingDate < new Date()) {
      throw new BadRequestException('Application deadline for this event has passed');
    }

    if (event.confirmedWorkersCount >= event.workersRequired) {
      throw new BadRequestException('All worker vacancies for this event have already been filled');
    }

    const roleRequirements = (event as typeof event & {
      roleRequirements?: Array<{
        categorySlug: string;
        categoryName: string;
        workersNeeded: number;
        confirmedCount: number;
        salaryAmount: unknown;
      }>;
    }).roleRequirements ?? [];

    let resolvedRoleSlug: string | null = dto.appliedRoleSlug?.trim().toLowerCase() || null;
    let resolvedRoleName: string | null = dto.appliedRoleName?.trim() || null;
    let resolvedSalary: number | null = null;

    if (roleRequirements.length > 0) {
      const requestedSlug = dto.appliedRoleSlug?.trim().toLowerCase();
      const requestedName = dto.appliedRoleName?.trim().toLowerCase();
      let matched = roleRequirements.find(
        (r) =>
          (requestedSlug && r.categorySlug.toLowerCase() === requestedSlug) ||
          (requestedName && r.categoryName.toLowerCase() === requestedName),
      );

      if ((requestedSlug || requestedName) && !matched) {
        throw new BadRequestException('Selected work category is not offered in this event');
      }

      if (!matched) {
        if (roleRequirements.length === 1) {
          matched = roleRequirements[0];
        } else {
          throw new BadRequestException('Please select a work category to apply for');
        }
      }

      if (matched.confirmedCount >= matched.workersNeeded) {
        throw new BadRequestException(
          `All slots for ${matched.categoryName} have already been filled`,
        );
      }

      resolvedRoleSlug = matched.categorySlug;
      resolvedRoleName = matched.categoryName;
      resolvedSalary = Number(matched.salaryAmount);
    }

    const existing = await this.prisma.eventApplication.findUnique({
      where: {
        eventId_workerProfileId: {
          eventId,
          workerProfileId: worker.id,
        },
      },
    });
    if (
      existing &&
      existing.status !== ApplicationStatus.REJECTED &&
      existing.status !== ApplicationStatus.WITHDRAWN
    ) {
      throw new ConflictException(
        `You have already applied to this event (Status: ${existing.status})`,
      );
    }

    const isReapply = Boolean(
      existing &&
        (existing.status === ApplicationStatus.REJECTED ||
          existing.status === ApplicationStatus.WITHDRAWN),
    );

    const application = await this.prisma.$transaction(async (tx) => {
      const saved = isReapply && existing
        ? await tx.eventApplication.update({
            where: { id: existing.id },
            data: {
              status: ApplicationStatus.PENDING,
              appliedRoleSlug: resolvedRoleSlug,
              appliedRoleName: resolvedRoleName,
              appliedSalary: resolvedSalary ?? null,
              coverNote: dto.coverNote?.trim() || null,
              rejectionReason: null,
              withdrawalReason: null,
              reviewedAt: null,
              withdrawnAt: null,
              appliedAt: new Date(),
            },
          })
        : await tx.eventApplication.create({
            data: {
              eventId,
              workerProfileId: worker.id,
              status: ApplicationStatus.PENDING,
              appliedRoleSlug: resolvedRoleSlug,
              appliedRoleName: resolvedRoleName,
              appliedSalary: resolvedSalary ?? undefined,
              coverNote: dto.coverNote?.trim() || null,
            },
          });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: saved.id,
          fromStatus: existing ? existing.status : null,
          toStatus: ApplicationStatus.PENDING,
          changedByUserId: workerUserId,
          reason: isReapply
            ? resolvedRoleName
              ? `Worker re-applied for ${resolvedRoleName}`
              : 'Worker re-applied after previous rejection/withdrawal'
            : resolvedRoleName
              ? `Worker submitted application for ${resolvedRoleName}`
              : 'Worker submitted application',
        },
      });

      return saved;
    });

    // Notify worker and owner
    await Promise.all([
      this.notificationsService.sendToUser({
        userId: workerUserId,
        type: NotificationType.APPLICATION_SUBMITTED,
        title: isReapply ? 'Application Re-submitted' : 'Application Submitted',
        body: resolvedRoleName
          ? `Your application for ${resolvedRoleName} at "${event.title}" has been sent to ${event.ownerProfile.businessName}.`
          : `Your application for "${event.title}" has been sent to ${event.ownerProfile.businessName}.`,
        data: { eventId: event.id, applicationId: application.id, screen: 'worker_my_work' },
      }),
      this.notificationsService.sendToUser({
        userId: event.ownerProfile.userId,
        type: NotificationType.NEW_APPLICATION,
        title: isReapply ? 'Worker Re-applied' : 'New Worker Application',
        body: resolvedRoleName
          ? `${worker.fullName} ${isReapply ? 're-applied' : 'applied'} as ${resolvedRoleName} for "${event.title}".`
          : `${worker.fullName} ${isReapply ? 're-applied' : 'applied'} for "${event.title}".`,
        data: { eventId: event.id, applicationId: application.id, screen: 'owner_applications' },
      }),
    ]);

    return application;
  }

  async withdrawPendingApplication(
    workerUserId: string,
    applicationId: string,
    dto: WithdrawApplicationDto,
  ) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: workerUserId } });
    if (!worker) {
      throw new NotFoundException('Worker profile not found');
    }

    const application = await this.prisma.eventApplication.findUnique({
      where: { id: applicationId },
      include: {
        event: { include: { ownerProfile: true } },
      },
    });
    if (!application || application.workerProfileId !== worker.id) {
      throw new NotFoundException('Application not found');
    }

    if (application.status === ApplicationStatus.ACCEPTED) {
      throw new BadRequestException(
        'Accepted applications cannot be withdrawn directly. Please use the accepted job cancellation process with a valid reason.',
      );
    }

    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        `Cannot withdraw an application with status ${application.status}`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const app = await tx.eventApplication.update({
        where: { id: applicationId },
        data: {
          status: ApplicationStatus.WITHDRAWN,
          withdrawalReason: dto.reason?.trim() || 'Withdrawn by worker',
          withdrawnAt: new Date(),
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId,
          fromStatus: ApplicationStatus.PENDING,
          toStatus: ApplicationStatus.WITHDRAWN,
          changedByUserId: workerUserId,
          reason: dto.reason?.trim() || 'Withdrawn by worker',
        },
      });

      return app;
    });

    await this.notificationsService.sendToUser({
      userId: application.event.ownerProfile.userId,
      type: NotificationType.APPLICATION_WITHDRAWN,
      title: 'Application Withdrawn',
      body: `${worker.fullName} withdrew their pending application for "${application.event.title}".`,
      data: { eventId: application.eventId, applicationId, screen: 'owner_applications' },
    });

    return updated;
  }

  async cancelAcceptedApplication(
    workerUserId: string,
    applicationId: string,
    dto: CancelAcceptedApplicationDto,
  ) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: workerUserId } });
    if (!worker) {
      throw new NotFoundException('Worker profile not found');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const application = await tx.eventApplication.findUnique({
        where: { id: applicationId },
        include: { event: { include: { ownerProfile: true } } },
      });

      if (!application || application.workerProfileId !== worker.id) {
        throw new NotFoundException('Application not found');
      }

      if (application.status !== ApplicationStatus.ACCEPTED) {
        throw new BadRequestException(
          'Only accepted applications require this cancellation process',
        );
      }

      if (
        application.event.status === EventStatus.COMPLETED ||
        application.event.status === EventStatus.CANCELLED
      ) {
        throw new BadRequestException('Cannot cancel after the event is completed or cancelled');
      }

      // Lock event row before decrementing confirmed count
      const lockedEvents = await tx.$queryRaw<
        Array<{ id: string; confirmed_workers_count: number }>
      >`SELECT id, confirmed_workers_count FROM events WHERE id = ${application.eventId}::uuid FOR UPDATE`;

      const lockedEvent = lockedEvents[0];
      if (!lockedEvent) {
        throw new NotFoundException('Event not found');
      }

      const nextCount = Math.max(0, lockedEvent.confirmed_workers_count - 1);

      await tx.event.update({
        where: { id: application.eventId },
        data: { confirmedWorkersCount: nextCount },
      });

      if (application.appliedRoleSlug) {
        const lockedRoles = await tx.$queryRaw<
          Array<{ id: string; confirmed_count: number }>
        >`SELECT id, confirmed_count FROM event_role_requirements WHERE event_id = ${application.eventId}::uuid AND category_slug = ${application.appliedRoleSlug} FOR UPDATE`;
        if (lockedRoles[0]) {
          await tx.eventRoleRequirement.update({
            where: { id: lockedRoles[0].id },
            data: { confirmedCount: Math.max(0, lockedRoles[0].confirmed_count - 1) },
          });
        }
      }

      await tx.eventAttendance.deleteMany({
        where: { applicationId },
      });

      const updated = await tx.eventApplication.update({
        where: { id: applicationId },
        data: {
          status: ApplicationStatus.WITHDRAWN,
          withdrawalReason: dto.reason.trim(),
          withdrawnAt: new Date(),
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId,
          fromStatus: ApplicationStatus.ACCEPTED,
          toStatus: ApplicationStatus.WITHDRAWN,
          changedByUserId: workerUserId,
          reason: `Accepted job cancelled by worker: ${dto.reason.trim()}`,
        },
      });

      return { updated, event: application.event };
    });

    await this.notificationsService.sendToUser({
      userId: result.event.ownerProfile.userId,
      type: NotificationType.ACCEPTED_WORKER_CANCELLED,
      title: 'Confirmed Worker Cancelled',
      body: `${worker.fullName} cancelled their confirmed spot for "${result.event.title}". Reason: ${dto.reason.trim()}`,
      data: { eventId: result.event.id, applicationId, screen: 'owner_applications' },
    });

    await this.auditService.log({
      actorUserId: workerUserId,
      action: 'ACCEPTED_APPLICATION_CANCELLED',
      entityType: 'EVENT_APPLICATION',
      entityId: applicationId,
      metadata: { reason: dto.reason.trim(), eventId: result.event.id },
    });

    return result.updated;
  }

  async getWorkerMyWork(workerUserId: string, query: MyWorkQueryDto) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: workerUserId } });
    if (!worker) {
      throw new NotFoundException('Worker profile not found');
    }

    const apps = await this.prisma.eventApplication.findMany({
      where: { workerProfileId: worker.id },
      include: {
        attendance: true,
        event: {
          include: {
            eventCategory: true,
            ownerProfile: {
              include: { user: { select: { mobileNumber: true, email: true } } },
            },
          },
        },
      },
      orderBy: { appliedAt: 'desc' },
    });

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const tab = query.tab?.toUpperCase();

    const filtered = apps.filter((app) => {
      const ev = app.event;
      if (!tab) return true;
      switch (tab) {
        case 'PENDING':
          return app.status === ApplicationStatus.PENDING && ev.status !== EventStatus.CANCELLED;
        case 'ACCEPTED':
          return app.status === ApplicationStatus.ACCEPTED && ev.status !== EventStatus.CANCELLED;
        case 'UPCOMING':
          return (
            app.status === ApplicationStatus.ACCEPTED &&
            (ev.status === EventStatus.PUBLISHED || ev.status === EventStatus.PAUSED) &&
            ev.eventDate >= todayStart
          );
        case 'ONGOING':
          return app.status === ApplicationStatus.ACCEPTED && ev.status === EventStatus.ONGOING;
        case 'COMPLETED':
          return app.status === ApplicationStatus.COMPLETED || ev.status === EventStatus.COMPLETED;
        case 'CANCELLED':
          return (
            ev.status === EventStatus.CANCELLED ||
            app.status === ApplicationStatus.REJECTED ||
            app.status === ApplicationStatus.WITHDRAWN
          );
        default:
          return true;
      }
    });

    return filtered.map((app) => {
      const canSeeOwnerContact =
        (app.status === ApplicationStatus.ACCEPTED || app.status === ApplicationStatus.COMPLETED) &&
        app.event.status !== EventStatus.CANCELLED;

      return {
        id: app.id,
        status: app.status,
        appliedRoleSlug: app.appliedRoleSlug,
        appliedRoleName: app.appliedRoleName,
        appliedSalary: app.appliedSalary != null ? Number(app.appliedSalary) : null,
        coverNote: app.coverNote,
        rejectionReason: app.rejectionReason,
        withdrawalReason: app.withdrawalReason,
        appliedAt: app.appliedAt,
        reviewedAt: app.reviewedAt,
        withdrawnAt: app.withdrawnAt,
        completedAt: app.completedAt,
        attendanceStatus: app.attendance?.status ?? null,
        event: {
          id: app.event.id,
          title: app.event.title,
          eventDate: app.event.eventDate,
          startTime: app.event.startTime,
          endTime: app.event.endTime,
          venueName: app.event.venueName,
          address: app.event.address,
          city: app.event.city,
          state: app.event.state,
          latitude: app.event.latitude,
          longitude: app.event.longitude,
          salaryAmount: Number(app.event.salaryAmount),
          salaryBasis: app.event.salaryBasis,
          status: app.event.status,
          cancellationReason: app.event.cancellationReason,
          eventCategory: app.event.eventCategory.name,
          owner: {
            fullName: app.event.ownerProfile.fullName,
            businessName: app.event.ownerProfile.businessName,
            profileImageUrl: app.event.ownerProfile.profileImageUrl,
            mobileNumber: canSeeOwnerContact ? app.event.ownerProfile.user.mobileNumber : null,
          },
        },
      };
    });
  }

  // ---- OWNER APPLICATION MANAGEMENT ----

  async getEventApplications(
    ownerUserId: string,
    eventId: string,
    query: EventApplicationsQueryDto,
  ) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: { roleRequirements: { orderBy: { createdAt: 'asc' } } },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.ownerProfileId !== ownerProfile.id) {
      throw new ForbiddenException('You do not own this event');
    }

    const [applications, groupedCounts] = await Promise.all([
      this.prisma.eventApplication.findMany({
        where: {
          eventId,
          ...(query.status ? { status: query.status } : {}),
        },
        include: {
          attendance: true,
          workerProfile: {
            include: {
              user: { select: { mobileNumber: true, email: true } },
              categoryAssignments: { include: { workerCategory: true } },
            },
          },
        },
        orderBy: { appliedAt: 'desc' },
      }),
      typeof this.prisma.eventApplication.groupBy === 'function'
        ? this.prisma.eventApplication.groupBy({
            by: ['status'],
            where: { eventId },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const statusCounts = {
      pending: 0,
      accepted: 0,
      rejected: 0,
      withdrawn: 0,
      completed: 0,
      total: 0,
    };
    for (const row of groupedCounts) {
      const c = row._count._all;
      statusCounts.total += c;
      if (row.status === ApplicationStatus.PENDING) statusCounts.pending = c;
      else if (row.status === ApplicationStatus.ACCEPTED) statusCounts.accepted = c;
      else if (row.status === ApplicationStatus.REJECTED) statusCounts.rejected = c;
      else if (row.status === ApplicationStatus.WITHDRAWN) statusCounts.withdrawn = c;
      else if (row.status === ApplicationStatus.COMPLETED) statusCounts.completed = c;
    }

    const roleReqs = (event as typeof event & {
      roleRequirements?: Array<{
        id: string;
        categoryName: string;
        categorySlug: string;
        workersNeeded: number;
        confirmedCount: number;
        salaryAmount: unknown;
      }>;
    }).roleRequirements ?? [];

    return {
      eventSummary: {
        id: event.id,
        title: event.title,
        status: event.status,
        workersRequired: event.workersRequired,
        confirmedWorkersCount: event.confirmedWorkersCount,
        remainingVacancies: Math.max(0, event.workersRequired - event.confirmedWorkersCount),
        statusCounts,
        roleRequirements: roleReqs.map((r) => ({
          id: r.id,
          categoryName: r.categoryName,
          categorySlug: r.categorySlug,
          workersNeeded: r.workersNeeded,
          confirmedCount: r.confirmedCount,
          remainingVacancies: Math.max(0, r.workersNeeded - r.confirmedCount),
          salaryAmount: Number(r.salaryAmount),
        })),
      },
      statusCounts,
      applications: applications.map((app) => this.formatApplicationForOwner(app)),
    };
  }

  async getApplicantProfileForEvent(ownerUserId: string, eventId: string, workerProfileId: string) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: { roleRequirements: { orderBy: { createdAt: 'asc' } } },
    });
    if (!event || event.ownerProfileId !== ownerProfile.id) {
      throw new ForbiddenException('You do not have access to this event');
    }

    const application = await this.prisma.eventApplication.findUnique({
      where: { eventId_workerProfileId: { eventId, workerProfileId } },
      include: {
        attendance: true,
        workerProfile: {
          include: {
            user: { select: { mobileNumber: true, email: true } },
            categoryAssignments: { include: { workerCategory: true } },
          },
        },
      },
    });
    if (!application) {
      throw new NotFoundException('Worker has not applied to this event');
    }

    const completedJobsCount = await this.prisma.eventApplication.count({
      where: { workerProfileId, status: ApplicationStatus.COMPLETED },
    });

    return {
      ...this.formatApplicationForOwner(application),
      worker: {
        ...this.formatApplicationForOwner(application).worker,
        address:
          application.status === ApplicationStatus.ACCEPTED ||
          application.status === ApplicationStatus.COMPLETED
            ? application.workerProfile.address
            : null,
        completedJobsCount,
      },
    };
  }

  async acceptApplication(ownerUserId: string, applicationId: string) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const existingApp = await tx.eventApplication.findUnique({
        where: { id: applicationId },
        include: {
          workerProfile: { select: { id: true, userId: true, fullName: true } },
        },
      });

      if (!existingApp) {
        throw new NotFoundException('Application not found');
      }

      // Row-level pessimistic lock on the parent event guarantees atomic vacancy enforcement
      const lockedEvents = await tx.$queryRaw<
        Array<{
          id: string;
          owner_profile_id: string;
          title: string;
          status: EventStatus;
          workers_required: number;
          confirmed_workers_count: number;
        }>
      >`SELECT id, owner_profile_id, title, status, workers_required, confirmed_workers_count FROM events WHERE id = ${existingApp.eventId}::uuid FOR UPDATE`;

      const event = lockedEvents[0];
      if (!event) {
        throw new NotFoundException('Event not found');
      }

      if (event.owner_profile_id !== ownerProfile.id) {
        throw new ForbiddenException('You do not own this event');
      }

      if (event.status !== EventStatus.PUBLISHED && event.status !== EventStatus.PAUSED) {
        throw new BadRequestException(
          `Cannot accept applications when event status is ${event.status}`,
        );
      }

      if (
        existingApp.status !== ApplicationStatus.PENDING &&
        existingApp.status !== ApplicationStatus.REJECTED
      ) {
        throw new BadRequestException(
          `Cannot accept an application with status ${existingApp.status}`,
        );
      }

      if (event.confirmed_workers_count >= event.workers_required) {
        throw new ConflictException(
          'All worker vacancies for this event are already filled. Cannot accept more workers.',
        );
      }

      if (existingApp.appliedRoleSlug) {
        const lockedRoles = await tx.$queryRaw<
          Array<{
            id: string;
            category_name: string;
            workers_needed: number;
            confirmed_count: number;
          }>
        >`SELECT id, category_name, workers_needed, confirmed_count FROM event_role_requirements WHERE event_id = ${event.id}::uuid AND category_slug = ${existingApp.appliedRoleSlug} FOR UPDATE`;
        const roleRow = lockedRoles[0];
        if (roleRow) {
          if (roleRow.confirmed_count >= roleRow.workers_needed) {
            throw new ConflictException(
              `All slots for ${roleRow.category_name} are already filled. Cannot accept more workers for this role.`,
            );
          }
          await tx.eventRoleRequirement.update({
            where: { id: roleRow.id },
            data: { confirmedCount: roleRow.confirmed_count + 1 },
          });
        }
      }

      const nextConfirmed = event.confirmed_workers_count + 1;

      await tx.event.update({
        where: { id: event.id },
        data: { confirmedWorkersCount: nextConfirmed },
      });

      const updatedApp = await tx.eventApplication.update({
        where: { id: applicationId },
        data: {
          status: ApplicationStatus.ACCEPTED,
          rejectionReason: null,
          reviewedAt: new Date(),
        },
      });

      await tx.eventAttendance.create({
        data: {
          eventId: event.id,
          applicationId: updatedApp.id,
          workerProfileId: existingApp.workerProfile.id,
          status: AttendanceStatus.UNMARKED,
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: updatedApp.id,
          fromStatus: existingApp.status,
          toStatus: ApplicationStatus.ACCEPTED,
          changedByUserId: ownerUserId,
          reason:
            existingApp.status === ApplicationStatus.REJECTED
              ? 'Accepted by owner after reconsideration'
              : 'Accepted by owner',
        },
      });

      return {
        application: updatedApp,
        eventTitle: event.title,
        eventId: event.id,
        workersRequired: event.workers_required,
        confirmedWorkersCount: nextConfirmed,
        remainingVacancies: Math.max(0, event.workers_required - nextConfirmed),
        workerUserId: existingApp.workerProfile.userId,
        workerName: existingApp.workerProfile.fullName,
      };
    });

    await Promise.all([
      this.notificationsService.sendToUser({
        userId: result.workerUserId,
        type: NotificationType.APPLICATION_ACCEPTED,
        title: 'Application Accepted!',
        body: `Congratulations! You have been confirmed for "${result.eventTitle}".`,
        data: {
          eventId: result.eventId,
          applicationId: result.application.id,
          screen: 'worker_my_work',
        },
      }),
      this.notificationsService.sendToUser({
        userId: ownerUserId,
        type: NotificationType.WORKER_CONFIRMED,
        title: 'Worker Confirmed',
        body: `${result.workerName} is confirmed for "${result.eventTitle}" (${result.confirmedWorkersCount}/${result.workersRequired} filled).`,
        data: {
          eventId: result.eventId,
          applicationId: result.application.id,
          screen: 'owner_applications',
        },
      }),
    ]);

    await this.auditService.log({
      actorUserId: ownerUserId,
      action: 'APPLICATION_ACCEPTED',
      entityType: 'EVENT_APPLICATION',
      entityId: applicationId,
      metadata: {
        eventId: result.eventId,
        confirmedWorkersCount: result.confirmedWorkersCount,
      },
    });

    return {
      application: result.application,
      vacancies: {
        workersRequired: result.workersRequired,
        confirmedWorkersCount: result.confirmedWorkersCount,
        remainingVacancies: result.remainingVacancies,
      },
    };
  }

  async rejectApplication(ownerUserId: string, applicationId: string, dto: RejectApplicationDto) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const application = await this.prisma.eventApplication.findUnique({
      where: { id: applicationId },
      include: {
        event: true,
        workerProfile: { select: { userId: true } },
      },
    });
    if (!application) {
      throw new NotFoundException('Application not found');
    }
    if (application.event.ownerProfileId !== ownerProfile.id) {
      throw new ForbiddenException('You do not own this event');
    }
    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        `Cannot reject an application with status ${application.status}`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const app = await tx.eventApplication.update({
        where: { id: applicationId },
        data: {
          status: ApplicationStatus.REJECTED,
          rejectionReason: dto.reason?.trim() || null,
          reviewedAt: new Date(),
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId,
          fromStatus: ApplicationStatus.PENDING,
          toStatus: ApplicationStatus.REJECTED,
          changedByUserId: ownerUserId,
          reason: dto.reason?.trim() || 'Rejected by owner',
        },
      });

      return app;
    });

    await this.notificationsService.sendToUser({
      userId: application.workerProfile.userId,
      type: NotificationType.APPLICATION_REJECTED,
      title: 'Application Update',
      body: `Your application for "${application.event.title}" was not selected this time.`,
      data: {
        eventId: application.eventId,
        applicationId,
        screen: 'worker_my_work',
      },
    });

    await this.auditService.log({
      actorUserId: ownerUserId,
      action: 'APPLICATION_REJECTED',
      entityType: 'EVENT_APPLICATION',
      entityId: applicationId,
    });

    return updated;
  }

  private formatApplicationForOwner(app: {
    id: string;
    eventId: string;
    status: ApplicationStatus;
    appliedRoleSlug?: string | null;
    appliedRoleName?: string | null;
    appliedSalary?: unknown;
    coverNote: string | null;
    rejectionReason: string | null;
    withdrawalReason: string | null;
    appliedAt: Date;
    reviewedAt: Date | null;
    attendance?: { status: AttendanceStatus } | null;
    workerProfile: {
      id: string;
      userId: string;
      fullName: string;
      profileImageUrl: string | null;
      experienceYears: number;
      previousExperience: string | null;
      currentLocation: string;
      city: string | null;
      languagesKnown: string[];
      user: { mobileNumber: string };
      categoryAssignments?: Array<{ workerCategory: { id: string; name: string; slug: string } }>;
    };
  }) {
    const rawMobile: string = app.workerProfile.user.mobileNumber;
    const canContact =
      app.status === ApplicationStatus.PENDING ||
      app.status === ApplicationStatus.ACCEPTED ||
      app.status === ApplicationStatus.COMPLETED;
    const visibleMobile: string | null = canContact ? rawMobile : null;

    return {
      id: app.id,
      eventId: app.eventId,
      status: app.status,
      appliedRoleSlug: app.appliedRoleSlug ?? null,
      appliedRoleName: app.appliedRoleName ?? null,
      appliedSalary: app.appliedSalary != null ? Number(app.appliedSalary) : null,
      coverNote: app.coverNote,
      rejectionReason: app.rejectionReason,
      withdrawalReason: app.withdrawalReason,
      appliedAt: app.appliedAt,
      reviewedAt: app.reviewedAt,
      attendanceStatus: app.attendance?.status ?? null,
      worker: {
        id: app.workerProfile.id,
        userId: app.workerProfile.userId,
        fullName: app.workerProfile.fullName,
        profileImageUrl: app.workerProfile.profileImageUrl,
        mobileNumber: visibleMobile,
        canContactDirectly: canContact,
        experienceYears: app.workerProfile.experienceYears,
        previousExperience: app.workerProfile.previousExperience,
        currentLocation: app.workerProfile.currentLocation,
        city: app.workerProfile.city,
        languagesKnown: app.workerProfile.languagesKnown,
        categories: app.workerProfile.categoryAssignments?.map((a) => a.workerCategory) ?? [],
      },
    };
  }
}
