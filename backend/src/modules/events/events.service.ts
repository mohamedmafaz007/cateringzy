import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  ApplicationStatus,
  Event,
  EventApplication,
  EventStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { calculateDistanceKm } from '../../common/utils/geo.util';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CancelEventDto,
  CreateCustomWorkerCategoryDto,
  CreateEventDto,
  DiscoverEventsQueryDto,
  EventRoleRequirementDto,
  OwnerEventsQueryDto,
  UpdateEventDto,
} from './dto/events.dto';

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  async getCategories() {
    const [eventCategories, workerCategories] = await Promise.all([
      this.prisma.eventCategory.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.workerCategory.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return { eventCategories, workerCategories };
  }

  async createCustomWorkerCategory(dto: CreateCustomWorkerCategoryDto) {
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException('Category name is required');
    }
    const baseSlug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `custom-${Date.now()}`;

    const existing = await this.prisma.workerCategory.findFirst({
      where: {
        OR: [{ slug: baseSlug }, { name: { equals: cleanName, mode: 'insensitive' } }],
      },
    });
    if (existing) {
      if (!existing.isActive) {
        return this.prisma.workerCategory.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }
      return existing;
    }

    return this.prisma.workerCategory.create({
      data: {
        name: cleanName,
        slug: baseSlug,
        description: 'Custom catering work category',
        isActive: true,
      },
    });
  }

  async createEvent(ownerUserId: string, dto: CreateEventDto) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const category = await this.prisma.eventCategory.findUnique({
      where: { id: dto.eventCategoryId },
    });
    if (!category || !category.isActive) {
      throw new BadRequestException('Selected event category is invalid');
    }

    const eventDate = new Date(dto.eventDate);
    const closingDate = new Date(dto.applicationClosingDate);
    this.validateEventDates(eventDate, closingDate, dto.saveAsDraft);

    const normalizedRoles = this.normalizeRoleRequirements(dto.roleRequirements);
    const effectiveWorkersRequired =
      normalizedRoles.length > 0
        ? normalizedRoles.reduce((sum, r) => sum + r.workersNeeded, 0)
        : dto.workersRequired;
    const effectiveCategories =
      normalizedRoles.length > 0
        ? normalizedRoles.map((r) => r.categorySlug)
        : dto.workerCategoriesNeeded;
    const effectiveSalary =
      normalizedRoles.length > 0
        ? Math.min(...normalizedRoles.map((r) => r.salaryAmount))
        : dto.salaryAmount;

    const status = dto.saveAsDraft ? EventStatus.DRAFT : EventStatus.PUBLISHED;

    const created = await this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          ownerProfileId: ownerProfile.id,
          eventCategoryId: dto.eventCategoryId,
          title: dto.title.trim(),
          description:
            dto.description?.trim() ||
            `${dto.title.trim()} at ${dto.venueName.trim()}, ${dto.city.trim()}`,
          eventDate,
          startTime: dto.startTime,
          endTime: dto.endTime,
          venueName: dto.venueName.trim(),
          address: dto.address.trim(),
          city: dto.city.trim(),
          state: dto.state.trim(),
          postalCode: dto.postalCode.trim(),
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          workersRequired: effectiveWorkersRequired,
          workerCategoriesNeeded: effectiveCategories,
          minExperienceYears: dto.minExperienceYears ?? 0,
          salaryAmount: new Prisma.Decimal(effectiveSalary),
          salaryBasis: dto.salaryBasis,
          foodAvailable: dto.foodAvailable,
          uniformAvailable: dto.uniformAvailable,
          accommodationAvailable: dto.accommodationAvailable,
          additionalInstructions: dto.additionalInstructions?.trim() || null,
          applicationClosingDate: closingDate,
          status,
          publishedAt: status === EventStatus.PUBLISHED ? new Date() : null,
          ...(normalizedRoles.length > 0
            ? {
                roleRequirements: {
                  create: normalizedRoles.map((r) => ({
                    categoryName: r.categoryName,
                    categorySlug: r.categorySlug,
                    workersNeeded: r.workersNeeded,
                    salaryAmount: new Prisma.Decimal(r.salaryAmount),
                  })),
                },
              }
            : {}),
        },
        include: {
          eventCategory: true,
          roleRequirements: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.eventStatusHistory.create({
        data: {
          eventId: event.id,
          fromStatus: null,
          toStatus: status,
          changedByUserId: ownerUserId,
          reason: status === EventStatus.DRAFT ? 'Saved as draft' : 'Created and published',
        },
      });

      return event;
    });

    await this.auditService.log({
      actorUserId: ownerUserId,
      action: status === EventStatus.DRAFT ? 'EVENT_DRAFT_CREATED' : 'EVENT_PUBLISHED',
      entityType: 'EVENT',
      entityId: created.id,
    });

    if (status === EventStatus.PUBLISHED) {
      await this.notifyWorkersForPublishedEvent(created, ownerProfile.businessName);
    }

    return this.formatEventForOwner(created);
  }

  async getOwnerEvents(ownerUserId: string, query: OwnerEventsQueryDto) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const where: Prisma.EventWhereInput = {
      ownerProfileId: ownerProfile.id,
      deletedAt: null,
    };

    const tab = query.tab?.toUpperCase();
    if (query.status) {
      where.status = query.status;
    } else if (tab && tab !== 'ALL') {
      if (tab === 'UPCOMING') {
        where.status = { in: [EventStatus.PUBLISHED, EventStatus.PAUSED] };
        where.eventDate = { gte: todayStart };
      } else if (tab === 'DRAFT') {
        where.status = EventStatus.DRAFT;
      } else if (tab === 'ONGOING') {
        where.status = EventStatus.ONGOING;
      } else if (tab === 'PAUSED') {
        where.status = EventStatus.PAUSED;
      } else if (tab === 'COMPLETED') {
        where.status = EventStatus.COMPLETED;
      } else if (tab === 'CANCELLED') {
        where.status = EventStatus.CANCELLED;
      }
    }

    const events = await this.prisma.event.findMany({
      where,
      include: {
        eventCategory: true,
        roleRequirements: { orderBy: { createdAt: 'asc' } },
        _count: {
          select: { applications: true },
        },
      },
      orderBy: [{ eventDate: 'asc' }, { createdAt: 'desc' }],
    });

    // Fetch pending counts per event
    const pendingGroups =
      events.length > 0
        ? await this.prisma.eventApplication.groupBy({
            by: ['eventId'],
            where: {
              eventId: { in: events.map((e) => e.id) },
              status: ApplicationStatus.PENDING,
            },
            _count: { _all: true },
          })
        : [];
    const pendingMap = new Map(pendingGroups.map((g) => [g.eventId, g._count._all]));

    return events.map((ev) => ({
      ...this.formatEventForOwner(ev),
      totalApplications: ev._count.applications,
      pendingApplications: pendingMap.get(ev.id) ?? 0,
    }));
  }

  async getOwnerEventById(ownerUserId: string, eventId: string) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    const [pendingCount, acceptedCount, rejectedCount, withdrawnCount] = await Promise.all([
      this.prisma.eventApplication.count({
        where: { eventId, status: ApplicationStatus.PENDING },
      }),
      this.prisma.eventApplication.count({
        where: { eventId, status: ApplicationStatus.ACCEPTED },
      }),
      this.prisma.eventApplication.count({
        where: { eventId, status: ApplicationStatus.REJECTED },
      }),
      this.prisma.eventApplication.count({
        where: { eventId, status: ApplicationStatus.WITHDRAWN },
      }),
    ]);

    return {
      ...this.formatEventForOwner(event),
      applicationStats: {
        pending: pendingCount,
        accepted: acceptedCount,
        rejected: rejectedCount,
        withdrawn: withdrawnCount,
      },
    };
  }

  async updateEvent(ownerUserId: string, eventId: string, dto: UpdateEventDto) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);

    if (event.status === EventStatus.COMPLETED || event.status === EventStatus.CANCELLED) {
      throw new BadRequestException(`Cannot edit a ${event.status.toLowerCase()} event`);
    }

    if (dto.workersRequired !== undefined && dto.workersRequired < event.confirmedWorkersCount) {
      throw new BadRequestException(
        `Cannot reduce required workers below already confirmed count (${event.confirmedWorkersCount})`,
      );
    }

    if (dto.eventCategoryId) {
      const cat = await this.prisma.eventCategory.findUnique({
        where: { id: dto.eventCategoryId },
      });
      if (!cat || !cat.isActive) {
        throw new BadRequestException('Selected event category is invalid');
      }
    }

    const nextEventDate = dto.eventDate ? new Date(dto.eventDate) : event.eventDate;
    const nextClosingDate = dto.applicationClosingDate
      ? new Date(dto.applicationClosingDate)
      : event.applicationClosingDate;
    this.validateEventDates(nextEventDate, nextClosingDate, event.status === EventStatus.DRAFT);

    const hasRoleRequirementsUpdate = dto.roleRequirements !== undefined;
    const normalizedRoles = hasRoleRequirementsUpdate
      ? this.normalizeRoleRequirements(dto.roleRequirements)
      : [];

    if (hasRoleRequirementsUpdate) {
      const existingRoleMap = new Map(event.roleRequirements.map((r) => [r.categorySlug, r]));
      const nextSlugs = new Set(normalizedRoles.map((r) => r.categorySlug));

      for (const existingRole of event.roleRequirements) {
        if (existingRole.confirmedCount > 0 && !nextSlugs.has(existingRole.categorySlug)) {
          throw new BadRequestException(
            `Cannot remove "${existingRole.categoryName}" because ${existingRole.confirmedCount} worker(s) are already confirmed`,
          );
        }
      }
      for (const nextRole of normalizedRoles) {
        const existingRole = existingRoleMap.get(nextRole.categorySlug);
        if (existingRole && nextRole.workersNeeded < existingRole.confirmedCount) {
          throw new BadRequestException(
            `Cannot reduce "${nextRole.categoryName}" count below already confirmed (${existingRole.confirmedCount})`,
          );
        }
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (hasRoleRequirementsUpdate) {
        const nextSlugs = normalizedRoles.map((r) => r.categorySlug);
        await tx.eventRoleRequirement.deleteMany({
          where: {
            eventId,
            ...(nextSlugs.length > 0 ? { categorySlug: { notIn: nextSlugs } } : {}),
          },
        });
        for (const r of normalizedRoles) {
          await tx.eventRoleRequirement.upsert({
            where: {
              eventId_categorySlug: { eventId, categorySlug: r.categorySlug },
            },
            update: {
              categoryName: r.categoryName,
              workersNeeded: r.workersNeeded,
              salaryAmount: new Prisma.Decimal(r.salaryAmount),
            },
            create: {
              eventId,
              categoryName: r.categoryName,
              categorySlug: r.categorySlug,
              workersNeeded: r.workersNeeded,
              salaryAmount: new Prisma.Decimal(r.salaryAmount),
            },
          });
        }
      }

      const derivedWorkersRequired =
        hasRoleRequirementsUpdate && normalizedRoles.length > 0
          ? normalizedRoles.reduce((sum, r) => sum + r.workersNeeded, 0)
          : dto.workersRequired;
      const derivedCategories =
        hasRoleRequirementsUpdate && normalizedRoles.length > 0
          ? normalizedRoles.map((r) => r.categorySlug)
          : dto.workerCategoriesNeeded;
      const derivedSalary =
        hasRoleRequirementsUpdate && normalizedRoles.length > 0
          ? Math.min(...normalizedRoles.map((r) => r.salaryAmount))
          : dto.salaryAmount;

      return tx.event.update({
        where: { id: eventId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.eventCategoryId !== undefined ? { eventCategoryId: dto.eventCategoryId } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.eventDate !== undefined ? { eventDate: nextEventDate } : {}),
          ...(dto.startTime !== undefined ? { startTime: dto.startTime } : {}),
          ...(dto.endTime !== undefined ? { endTime: dto.endTime } : {}),
          ...(dto.venueName !== undefined ? { venueName: dto.venueName.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
          ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
          ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
          ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(derivedWorkersRequired !== undefined
            ? { workersRequired: derivedWorkersRequired }
            : {}),
          ...(derivedCategories !== undefined
            ? { workerCategoriesNeeded: derivedCategories }
            : {}),
          ...(dto.minExperienceYears !== undefined
            ? { minExperienceYears: dto.minExperienceYears }
            : {}),
          ...(derivedSalary !== undefined ? { salaryAmount: new Prisma.Decimal(derivedSalary) } : {}),
          ...(dto.salaryBasis !== undefined ? { salaryBasis: dto.salaryBasis } : {}),
          ...(dto.foodAvailable !== undefined ? { foodAvailable: dto.foodAvailable } : {}),
          ...(dto.uniformAvailable !== undefined ? { uniformAvailable: dto.uniformAvailable } : {}),
          ...(dto.accommodationAvailable !== undefined
            ? { accommodationAvailable: dto.accommodationAvailable }
            : {}),
          ...(dto.additionalInstructions !== undefined
            ? { additionalInstructions: dto.additionalInstructions.trim() }
            : {}),
          ...(dto.applicationClosingDate !== undefined
            ? { applicationClosingDate: nextClosingDate }
            : {}),
        },
        include: {
          eventCategory: true,
          roleRequirements: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    // Notify accepted workers if a published/paused/ongoing event was edited
    if (event.status !== EventStatus.DRAFT) {
      const acceptedApps = await this.prisma.eventApplication.findMany({
        where: { eventId, status: ApplicationStatus.ACCEPTED },
        include: { workerProfile: { select: { userId: true } } },
      });
      const workerUserIds = acceptedApps.map((a) => a.workerProfile.userId);
      if (workerUserIds.length > 0) {
        await this.notificationsService.sendToUsers({
          userIds: workerUserIds,
          type: NotificationType.EVENT_UPDATED,
          title: 'Event Details Updated',
          body: `Details for "${updated.title}" have been updated by the organizer.`,
          data: { eventId: updated.id, screen: 'worker_event_details' },
        });
      }
    }

    return this.formatEventForOwner(updated);
  }

  async publishEvent(ownerUserId: string, eventId: string) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.PAUSED) {
      throw new BadRequestException(`Cannot publish event from status ${event.status}`);
    }
    this.validateEventDates(event.eventDate, event.applicationClosingDate, false);

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.PUBLISHED,
          publishedAt: event.publishedAt ?? new Date(),
        },
        include: { eventCategory: true },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.PUBLISHED,
          changedByUserId: ownerUserId,
          reason: 'Published by owner',
        },
      });
      return ev;
    });

    if (!event.publishedAt) {
      const ownerProfile = await this.prisma.ownerProfile.findUnique({
        where: { id: updated.ownerProfileId },
        select: { businessName: true },
      });
      await this.notifyWorkersForPublishedEvent(
        updated,
        ownerProfile?.businessName || 'A Catering Service',
      );
    }

    return this.formatEventForOwner(updated);
  }

  async togglePauseApplications(ownerUserId: string, eventId: string) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status !== EventStatus.PUBLISHED && event.status !== EventStatus.PAUSED) {
      throw new BadRequestException(
        'Only published or paused events can toggle application intake',
      );
    }

    const nextStatus =
      event.status === EventStatus.PUBLISHED ? EventStatus.PAUSED : EventStatus.PUBLISHED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: { status: nextStatus },
        include: { eventCategory: true },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: nextStatus,
          changedByUserId: ownerUserId,
          reason:
            nextStatus === EventStatus.PAUSED ? 'Applications paused' : 'Applications resumed',
        },
      });
      return ev;
    });

    return this.formatEventForOwner(updated);
  }

  async markOngoing(ownerUserId: string, eventId: string) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status !== EventStatus.PUBLISHED && event.status !== EventStatus.PAUSED) {
      throw new BadRequestException('Only published or paused events can be marked ongoing');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.ONGOING },
        include: { eventCategory: true },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.ONGOING,
          changedByUserId: ownerUserId,
          reason: 'Event started / marked ongoing',
        },
      });
      return ev;
    });

    return this.formatEventForOwner(updated);
  }

  async cancelEvent(ownerUserId: string, eventId: string, dto: CancelEventDto) {
    const event = await this.ensureOwnerEvent(ownerUserId, eventId);
    if (event.status === EventStatus.CANCELLED || event.status === EventStatus.COMPLETED) {
      throw new BadRequestException(`Event is already ${event.status.toLowerCase()}`);
    }

    const affectedApps = await this.prisma.eventApplication.findMany({
      where: {
        eventId,
        status: { in: [ApplicationStatus.PENDING, ApplicationStatus.ACCEPTED] },
      },
      include: { workerProfile: { select: { userId: true } } },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.CANCELLED,
          cancellationReason: dto.reason.trim(),
          cancelledAt: new Date(),
        },
        include: { eventCategory: true },
      });

      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.CANCELLED,
          changedByUserId: ownerUserId,
          reason: dto.reason.trim(),
        },
      });

      return ev;
    });

    const workerUserIds = affectedApps.map((a) => a.workerProfile.userId);
    if (workerUserIds.length > 0) {
      await this.notificationsService.sendToUsers({
        userIds: workerUserIds,
        type: NotificationType.EVENT_CANCELLED,
        title: 'Event Cancelled',
        body: `"${event.title}" has been cancelled. Reason: ${dto.reason.trim()}`,
        data: { eventId: event.id, screen: 'worker_my_work' },
      });
    }

    await this.auditService.log({
      actorUserId: ownerUserId,
      action: 'EVENT_CANCELLED',
      entityType: 'EVENT',
      entityId: event.id,
      metadata: { reason: dto.reason.trim() },
    });

    return this.formatEventForOwner(updated);
  }

  async duplicateEvent(ownerUserId: string, eventId: string) {
    const source = await this.ensureOwnerEvent(ownerUserId, eventId);

    const futureEventDate = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    futureEventDate.setUTCHours(0, 0, 0, 0);
    const futureClosingDate = new Date(Date.now() + 5 * 24 * 3600 * 1000);

    const duplicated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.create({
        data: {
          ownerProfileId: source.ownerProfileId,
          eventCategoryId: source.eventCategoryId,
          title: `${source.title} (Copy)`.slice(0, 180),
          description: source.description,
          eventDate: futureEventDate,
          startTime: source.startTime,
          endTime: source.endTime,
          venueName: source.venueName,
          address: source.address,
          city: source.city,
          state: source.state,
          postalCode: source.postalCode,
          latitude: source.latitude,
          longitude: source.longitude,
          workersRequired: source.workersRequired,
          workerCategoriesNeeded: source.workerCategoriesNeeded,
          minExperienceYears: source.minExperienceYears,
          salaryAmount: source.salaryAmount,
          salaryBasis: source.salaryBasis,
          foodAvailable: source.foodAvailable,
          uniformAvailable: source.uniformAvailable,
          accommodationAvailable: source.accommodationAvailable,
          additionalInstructions: source.additionalInstructions,
          applicationClosingDate: futureClosingDate,
          status: EventStatus.DRAFT,
          ...(source.roleRequirements.length > 0
            ? {
                roleRequirements: {
                  create: source.roleRequirements.map((r) => ({
                    categoryName: r.categoryName,
                    categorySlug: r.categorySlug,
                    workersNeeded: r.workersNeeded,
                    salaryAmount: r.salaryAmount,
                  })),
                },
              }
            : {}),
        },
        include: {
          eventCategory: true,
          roleRequirements: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.eventStatusHistory.create({
        data: {
          eventId: ev.id,
          fromStatus: null,
          toStatus: EventStatus.DRAFT,
          changedByUserId: ownerUserId,
          reason: `Duplicated from event ${source.id}`,
        },
      });

      return ev;
    });

    return this.formatEventForOwner(duplicated);
  }

  async discoverEvents(workerUserId: string, query: DiscoverEventsQueryDto) {
    const worker = await this.prisma.workerProfile.findUnique({
      where: { userId: workerUserId },
      select: { id: true, latitude: true, longitude: true },
    });

    const now = new Date();
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const where: Prisma.EventWhereInput = {
      status: EventStatus.PUBLISHED,
      deletedAt: null,
      applicationClosingDate: { gte: now },
      eventDate: {
        gte: query.dateFrom ? new Date(query.dateFrom) : todayStart,
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      },
      ...(query.city ? { city: { contains: query.city.trim(), mode: 'insensitive' } } : {}),
      ...(query.eventCategoryId ? { eventCategoryId: query.eventCategoryId } : {}),
      ...(query.workerCategory ? { workerCategoriesNeeded: { has: query.workerCategory } } : {}),
      ...(query.maxExperience !== undefined
        ? { minExperienceYears: { lte: query.maxExperience } }
        : {}),
      ...(query.minSalary !== undefined || query.maxSalary !== undefined
        ? {
            salaryAmount: {
              ...(query.minSalary !== undefined
                ? { gte: new Prisma.Decimal(query.minSalary) }
                : {}),
              ...(query.maxSalary !== undefined
                ? { lte: new Prisma.Decimal(query.maxSalary) }
                : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q.trim(), mode: 'insensitive' } },
              { description: { contains: query.q.trim(), mode: 'insensitive' } },
              { venueName: { contains: query.q.trim(), mode: 'insensitive' } },
              { city: { contains: query.q.trim(), mode: 'insensitive' } },
              {
                ownerProfile: {
                  businessName: { contains: query.q.trim(), mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const events = await this.prisma.event.findMany({
      where,
      include: {
        eventCategory: true,
        roleRequirements: { orderBy: { createdAt: 'asc' } },
        ownerProfile: {
          select: {
            id: true,
            businessName: true,
            fullName: true,
            profileImageUrl: true,
          },
        },
        ...(worker
          ? {
              applications: {
                where: { workerProfileId: worker.id },
                select: { id: true, status: true },
              },
            }
          : {}),
      },
      orderBy: { publishedAt: 'desc' },
    });

    const refLat = query.lat ?? worker?.latitude ?? null;
    const refLng = query.lng ?? worker?.longitude ?? null;

    let mapped = events
      .filter((e) => e.confirmedWorkersCount < e.workersRequired)
      .map((ev) => {
        const distanceKm =
          refLat != null && refLng != null && ev.latitude != null && ev.longitude != null
            ? calculateDistanceKm(refLat, refLng, ev.latitude, ev.longitude)
            : null;
        const myApp =
          (ev as typeof ev & { applications?: EventApplication[] }).applications?.[0] ?? null;
        return {
          id: ev.id,
          title: ev.title,
          description: ev.description,
          eventDate: ev.eventDate,
          startTime: ev.startTime,
          endTime: ev.endTime,
          venueName: ev.venueName,
          city: ev.city,
          state: ev.state,
          latitude: ev.latitude,
          longitude: ev.longitude,
          workersRequired: ev.workersRequired,
          confirmedWorkersCount: ev.confirmedWorkersCount,
          remainingVacancies: Math.max(0, ev.workersRequired - ev.confirmedWorkersCount),
          workerCategoriesNeeded: ev.workerCategoriesNeeded,
          roleRequirements: this.formatRoleRequirements(ev.roleRequirements),
          minExperienceYears: ev.minExperienceYears,
          salaryAmount: Number(ev.salaryAmount),
          salaryBasis: ev.salaryBasis,
          foodAvailable: ev.foodAvailable,
          uniformAvailable: ev.uniformAvailable,
          accommodationAvailable: ev.accommodationAvailable,
          applicationClosingDate: ev.applicationClosingDate,
          publishedAt: ev.publishedAt,
          eventCategory: ev.eventCategory,
          owner: ev.ownerProfile,
          distanceKm,
          myApplicationStatus: myApp?.status ?? null,
        };
      });

    if (query.radiusKm !== undefined && refLat != null && refLng != null) {
      mapped = mapped.filter(
        (item) => item.distanceKm !== null && item.distanceKm <= query.radiusKm!,
      );
    }

    switch (query.sortBy) {
      case 'nearest':
        mapped.sort((a, b) => (a.distanceKm ?? 999999) - (b.distanceKm ?? 999999));
        break;
      case 'salary_high':
        mapped.sort((a, b) => b.salaryAmount - a.salaryAmount);
        break;
      case 'salary_low':
        mapped.sort((a, b) => a.salaryAmount - b.salaryAmount);
        break;
      case 'closing_soon':
        mapped.sort(
          (a, b) =>
            new Date(a.applicationClosingDate).getTime() -
            new Date(b.applicationClosingDate).getTime(),
        );
        break;
      case 'latest':
      default:
        break;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const total = mapped.length;
    const start = (page - 1) * limit;
    const items = mapped.slice(start, start + limit);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getWorkerEventDetails(workerUserId: string, eventId: string, lat?: number, lng?: number) {
    const worker = await this.prisma.workerProfile.findUnique({
      where: { userId: workerUserId },
      select: { id: true, latitude: true, longitude: true },
    });

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        eventCategory: true,
        roleRequirements: { orderBy: { createdAt: 'asc' } },
        ownerProfile: {
          include: {
            user: { select: { mobileNumber: true, email: true } },
          },
        },
        ...(worker
          ? {
              applications: {
                where: { workerProfileId: worker.id },
              },
            }
          : {}),
      },
    });

    const eventWithApps = event as typeof event & { applications?: EventApplication[] };
    if (!event || (event.status === EventStatus.DRAFT && !eventWithApps.applications?.length)) {
      throw new NotFoundException('Event not found');
    }

    const myApp = eventWithApps.applications?.[0] ?? null;
    const canViewOwnerContact =
      myApp &&
      (myApp.status === ApplicationStatus.ACCEPTED || myApp.status === ApplicationStatus.COMPLETED);

    const refLat = lat ?? worker?.latitude ?? null;
    const refLng = lng ?? worker?.longitude ?? null;
    const distanceKm =
      refLat != null && refLng != null && event.latitude != null && event.longitude != null
        ? calculateDistanceKm(refLat, refLng, event.latitude, event.longitude)
        : null;

    return {
      id: event.id,
      title: event.title,
      description: event.description,
      eventDate: event.eventDate,
      startTime: event.startTime,
      endTime: event.endTime,
      venueName: event.venueName,
      address: event.address,
      city: event.city,
      state: event.state,
      postalCode: event.postalCode,
      latitude: event.latitude,
      longitude: event.longitude,
      workersRequired: event.workersRequired,
      confirmedWorkersCount: event.confirmedWorkersCount,
      remainingVacancies: Math.max(0, event.workersRequired - event.confirmedWorkersCount),
      workerCategoriesNeeded: event.workerCategoriesNeeded,
      roleRequirements: this.formatRoleRequirements(event.roleRequirements),
      minExperienceYears: event.minExperienceYears,
      salaryAmount: Number(event.salaryAmount),
      salaryBasis: event.salaryBasis,
      foodAvailable: event.foodAvailable,
      uniformAvailable: event.uniformAvailable,
      accommodationAvailable: event.accommodationAvailable,
      additionalInstructions: event.additionalInstructions,
      applicationClosingDate: event.applicationClosingDate,
      status: event.status,
      cancellationReason: event.cancellationReason,
      eventCategory: event.eventCategory,
      distanceKm,
      owner: {
        id: event.ownerProfile.id,
        fullName: event.ownerProfile.fullName,
        businessName: event.ownerProfile.businessName,
        businessAddress: event.ownerProfile.businessAddress,
        businessDescription: event.ownerProfile.businessDescription,
        profileImageUrl: event.ownerProfile.profileImageUrl,
        ...(canViewOwnerContact
          ? {
              mobileNumber: event.ownerProfile.user.mobileNumber,
              email: event.ownerProfile.user.email,
            }
          : {
              mobileNumber: null,
              contactHiddenReason: 'Contact details are unlocked once your application is accepted',
            }),
      },
      myApplication: myApp
        ? {
            id: myApp.id,
            status: myApp.status,
            appliedRoleSlug: myApp.appliedRoleSlug,
            appliedRoleName: myApp.appliedRoleName,
            appliedSalary: myApp.appliedSalary != null ? Number(myApp.appliedSalary) : null,
            appliedAt: myApp.appliedAt,
            reviewedAt: myApp.reviewedAt,
            rejectionReason: myApp.rejectionReason,
          }
        : null,
    };
  }

  async ensureOwnerEvent(ownerUserId: string, eventId: string) {
    const ownerProfile = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerUserId },
    });
    if (!ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include: {
        eventCategory: true,
        roleRequirements: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.ownerProfileId !== ownerProfile.id) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }

  private async notifyWorkersForPublishedEvent(event: Event, businessName: string) {
    try {
      const workers = await this.prisma.user.findMany({
        where: {
          role: UserRole.WORKER,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          workerProfile: {
            OR: [
              { city: { equals: event.city, mode: 'insensitive' } },
              { state: { equals: event.state, mode: 'insensitive' } },
              { city: null },
              ...(event.workerCategoriesNeeded?.length
                ? [
                    {
                      categoryAssignments: {
                        some: {
                          workerCategory: {
                            name: { in: event.workerCategoriesNeeded },
                          },
                        },
                      },
                    },
                  ]
                : []),
            ],
          },
        },
        select: { id: true },
        take: 500,
      });

      const workerUserIds = workers.map((w) => w.id);
      if (workerUserIds.length === 0) return;

      const dateLabel = new Date(event.eventDate).toISOString().split('T')[0];
      await this.notificationsService.sendToUsers({
        userIds: workerUserIds,
        type: NotificationType.NEW_EVENT_PUBLISHED,
        title: 'New Catering Job Posted!',
        body: `${businessName} is hiring ${event.workersRequired} staff for "${event.title}" in ${event.city} on ${dateLabel}.`,
        data: {
          eventId: event.id,
          screen: 'worker_event_details',
        },
      });
    } catch {
      // Never block event publishing if notification broadcast has a transient error
    }
  }

  private validateEventDates(eventDate: Date, closingDate: Date, isDraft = false) {
    if (Number.isNaN(eventDate.getTime()) || Number.isNaN(closingDate.getTime())) {
      throw new BadRequestException('Invalid event date or closing date');
    }
    if (!isDraft) {
      const yesterday = new Date();
      yesterday.setUTCHours(0, 0, 0, 0);
      if (eventDate < yesterday) {
        throw new BadRequestException('Event date cannot be in the past');
      }
      if (closingDate > new Date(eventDate.getTime() + 24 * 3600 * 1000)) {
        throw new BadRequestException('Application closing date cannot be after the event date');
      }
    }
  }

  private normalizeRoleRequirements(items?: EventRoleRequirementDto[]) {
    if (!items || items.length === 0) return [];
    const bySlug = new Map<
      string,
      { categoryName: string; categorySlug: string; workersNeeded: number; salaryAmount: number }
    >();
    for (const item of items) {
      const cleanName = item.categoryName.trim();
      const rawSlug = item.categorySlug.trim().toLowerCase();
      const slug =
        rawSlug ||
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        'role';
      if (!cleanName) continue;
      bySlug.set(slug, {
        categoryName: cleanName,
        categorySlug: slug,
        workersNeeded: Math.max(1, Math.trunc(item.workersNeeded)),
        salaryAmount: Number(item.salaryAmount),
      });
    }
    return Array.from(bySlug.values());
  }

  private formatRoleRequirements(
    rows?: Array<{
      id: string;
      categoryName: string;
      categorySlug: string;
      workersNeeded: number;
      confirmedCount: number;
      salaryAmount: unknown;
    }>,
  ) {
    return (rows ?? []).map((r) => ({
      id: r.id,
      categoryName: r.categoryName,
      categorySlug: r.categorySlug,
      workersNeeded: r.workersNeeded,
      confirmedCount: r.confirmedCount,
      remainingVacancies: Math.max(0, r.workersNeeded - r.confirmedCount),
      salaryAmount: Number(r.salaryAmount),
    }));
  }

  private formatEventForOwner<
    T extends {
      workersRequired: number;
      confirmedWorkersCount: number;
      salaryAmount: unknown;
      roleRequirements?: Array<{
        id: string;
        categoryName: string;
        categorySlug: string;
        workersNeeded: number;
        confirmedCount: number;
        salaryAmount: unknown;
      }>;
    },
  >(ev: T) {
    return {
      ...ev,
      salaryAmount: Number(ev.salaryAmount),
      remainingVacancies: Math.max(0, ev.workersRequired - ev.confirmedWorkersCount),
      roleRequirements: this.formatRoleRequirements(ev.roleRequirements),
    };
  }
}
