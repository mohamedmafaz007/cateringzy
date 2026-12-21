import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountStatus,
  ApplicationStatus,
  AttendanceStatus,
  DevicePlatform,
  EventStatus,
  NotificationType,
  Prisma,
  ReportStatus,
  SalaryBasis,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { RedisService } from '../../common/services/redis.service';
import { redactPhone } from '../../common/utils/phone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { WhatsappVerificationService } from '../auth/whatsapp-verification.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  buildCsvDocument,
  dateBucketKey,
  maskDeviceToken,
  slugifyCategory,
} from './admin.util';
import {
  AdminApplicationsQueryDto,
  AdminAttendanceQueryDto,
  AdminAuditLogsQueryDto,
  AdminDeviceTokensQueryDto,
  AdminEventsQueryDto,
  AdminNotificationsQueryDto,
  AdminOtpQueryDto,
  AdminOwnersQueryDto,
  AdminPaginationDto,
  AdminReasonDto,
  AdminReportsQueryDto,
  AdminSessionsQueryDto,
  AdminUpdateOwnerDto,
  AdminUpdateWorkerDto,
  AdminWebhookEventsQueryDto,
  AdminWhatsappChallengesQueryDto,
  AdminWorkersQueryDto,
  AnalyticsQueryDto,
  BroadcastAudience,
  BroadcastNotificationDto,
  CreateCategoryDto,
  ManualVerifyMobileDto,
  ReportActionTaken,
  ResolveReportDto,
  UpdateCategoryDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

const MAX_EXPORT_ROWS = 10000;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional()
    private readonly whatsappVerificationService?: WhatsappVerificationService,
  ) {}

  // ---- Executive Summary & Analytics ----

  async getPlatformStats() {
    const [
      totalOwners,
      totalWorkers,
      suspendedUsers,
      deactivatedUsers,
      verifiedUsers,
      lockedUsers,
      totalEvents,
      publishedEvents,
      ongoingEvents,
      pausedEvents,
      draftEvents,
      cancelledEvents,
      completedEvents,
      totalApplications,
      pendingApplications,
      acceptedApplications,
      rejectedApplications,
      openReports,
      activeSessions,
      activeDeviceTokens,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.OWNER, deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.WORKER, deletedAt: null } }),
      this.prisma.user.count({ where: { status: AccountStatus.SUSPENDED, deletedAt: null } }),
      this.prisma.user.count({ where: { status: AccountStatus.DEACTIVATED } }),
      this.prisma.user.count({ where: { isMobileVerified: true, deletedAt: null } }),
      this.prisma.user.count({
        where: { lockedUntil: { gt: new Date() }, deletedAt: null },
      }),
      this.prisma.event.count({ where: { deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.ONGOING, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.PAUSED, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.DRAFT, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.CANCELLED, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.COMPLETED, deletedAt: null } }),
      this.prisma.eventApplication.count(),
      this.prisma.eventApplication.count({ where: { status: ApplicationStatus.PENDING } }),
      this.prisma.eventApplication.count({ where: { status: ApplicationStatus.ACCEPTED } }),
      this.prisma.eventApplication.count({ where: { status: ApplicationStatus.REJECTED } }),
      this.prisma.report.count({
        where: { status: { in: [ReportStatus.OPEN, ReportStatus.UNDER_REVIEW] } },
      }),
      this.prisma.accountSession.count({
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
      }),
      this.prisma.deviceToken.count({ where: { isActive: true } }),
    ]);

    return {
      users: {
        totalOwners,
        totalWorkers,
        suspendedUsers,
        deactivatedUsers,
        verifiedUsers,
        lockedUsers,
      },
      events: {
        totalEvents,
        publishedEvents,
        ongoingEvents,
        pausedEvents,
        draftEvents,
        cancelledEvents,
        completedEvents,
      },
      applications: {
        totalApplications,
        pendingApplications,
        acceptedApplications,
        rejectedApplications,
      },
      reports: { openReports },
      security: { activeSessions, activeDeviceTokens },
    };
  }

  async getAnalyticsOverview(query: AnalyticsQueryDto) {
    const now = new Date();
    const to = query.to ? new Date(query.to) : now;
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 29 * 24 * 3600 * 1000);
    const granularity = query.granularity ?? 'day';

    const periodMs = Math.max(24 * 3600 * 1000, to.getTime() - from.getTime());
    const prevFrom = new Date(from.getTime() - periodMs);

    const [
      usersInPeriod,
      usersPrevPeriod,
      eventsInPeriod,
      eventsPrevPeriod,
      appsInPeriod,
      appsPrevPeriod,
      eventsByStatusRaw,
      appsByStatusRaw,
      eventsWithCategory,
      attendanceByStatusRaw,
      whatsappChallenges,
      otpVerifiedCount,
      salaryStatsRaw,
      ownersByCityRaw,
      workersByCityRaw,
      eventsByCityRaw,
      roleDemandRaw,
      workerSupplyRaw,
      overdueUnmarkedCount,
      webhookOutcomesRaw,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          role: { in: [UserRole.OWNER, UserRole.WORKER] },
          deletedAt: null,
          createdAt: { gte: from, lte: to },
        },
        select: { role: true, createdAt: true },
      }),
      this.prisma.user.count({
        where: {
          role: { in: [UserRole.OWNER, UserRole.WORKER] },
          deletedAt: null,
          createdAt: { gte: prevFrom, lt: from },
        },
      }),
      this.prisma.event.findMany({
        where: { deletedAt: null, createdAt: { gte: from, lte: to } },
        select: {
          status: true,
          createdAt: true,
          workersRequired: true,
          confirmedWorkersCount: true,
        },
      }),
      this.prisma.event.count({
        where: { deletedAt: null, createdAt: { gte: prevFrom, lt: from } },
      }),
      this.prisma.eventApplication.findMany({
        where: { appliedAt: { gte: from, lte: to } },
        select: { status: true, appliedAt: true },
      }),
      this.prisma.eventApplication.count({
        where: { appliedAt: { gte: prevFrom, lt: from } },
      }),
      this.prisma.event.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.eventApplication.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.eventCategory.findMany({
        where: { isActive: true },
        select: {
          name: true,
          _count: { select: { events: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.eventAttendance.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.whatsappVerificationChallenge.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.otpVerification.count({ where: { verifiedAt: { not: null } } }),
      this.prisma.event.groupBy({
        by: ['salaryBasis'],
        where: { deletedAt: null },
        _avg: { salaryAmount: true },
        _min: { salaryAmount: true },
        _max: { salaryAmount: true },
        _count: { _all: true },
      }),
      this.prisma.ownerProfile.groupBy({
        by: ['city'],
        where: { city: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.workerProfile.groupBy({
        by: ['city'],
        where: { city: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.event.groupBy({
        by: ['city'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.eventRoleRequirement.groupBy({
        by: ['categoryName'],
        _sum: { workersNeeded: true, confirmedCount: true },
        _avg: { salaryAmount: true },
      }),
      this.prisma.workerCategory.findMany({
        where: { isActive: true },
        select: {
          name: true,
          _count: { select: { workerAssignments: true } },
        },
      }),
      this.prisma.eventAttendance.count({
        where: {
          status: AttendanceStatus.UNMARKED,
          event: { eventDate: { lt: now }, deletedAt: null },
        },
      }),
      this.prisma.whatsappWebhookEvent.groupBy({
        by: ['outcome'],
        _count: { _all: true },
      }),
    ]);

    // Time-series buckets
    const signupBuckets = new Map<string, { date: string; owners: number; workers: number }>();
    for (const u of usersInPeriod) {
      const key = dateBucketKey(u.createdAt, granularity);
      const entry = signupBuckets.get(key) ?? { date: key, owners: 0, workers: 0 };
      if (u.role === UserRole.OWNER) entry.owners++;
      if (u.role === UserRole.WORKER) entry.workers++;
      signupBuckets.set(key, entry);
    }

    const eventBuckets = new Map<
      string,
      { date: string; created: number; published: number; completed: number; cancelled: number }
    >();
    let totalSeatsNeeded = 0;
    let totalSeatsFilled = 0;
    for (const e of eventsInPeriod) {
      const key = dateBucketKey(e.createdAt, granularity);
      const entry = eventBuckets.get(key) ?? {
        date: key,
        created: 0,
        published: 0,
        completed: 0,
        cancelled: 0,
      };
      entry.created++;
      if (e.status === EventStatus.PUBLISHED || e.status === EventStatus.ONGOING) {
        entry.published++;
      } else if (e.status === EventStatus.COMPLETED) {
        entry.completed++;
      } else if (e.status === EventStatus.CANCELLED) {
        entry.cancelled++;
      }
      totalSeatsNeeded += e.workersRequired;
      totalSeatsFilled += e.confirmedWorkersCount;
      eventBuckets.set(key, entry);
    }

    const appBuckets = new Map<string, { date: string; submitted: number; accepted: number }>();
    for (const a of appsInPeriod) {
      const key = dateBucketKey(a.appliedAt, granularity);
      const entry = appBuckets.get(key) ?? { date: key, submitted: 0, accepted: 0 };
      entry.submitted++;
      if (a.status === ApplicationStatus.ACCEPTED || a.status === ApplicationStatus.COMPLETED) {
        entry.accepted++;
      }
      appBuckets.set(key, entry);
    }

    // Merge Top Cities
    const cityMap = new Map<string, { city: string; owners: number; workers: number; events: number }>();
    for (const row of ownersByCityRaw) {
      const city = row.city?.trim();
      if (!city) continue;
      const key = city.toLowerCase();
      const entry = cityMap.get(key) ?? { city, owners: 0, workers: 0, events: 0 };
      entry.owners += row._count._all;
      cityMap.set(key, entry);
    }
    for (const row of workersByCityRaw) {
      const city = row.city?.trim();
      if (!city) continue;
      const key = city.toLowerCase();
      const entry = cityMap.get(key) ?? { city, owners: 0, workers: 0, events: 0 };
      entry.workers += row._count._all;
      cityMap.set(key, entry);
    }
    for (const row of eventsByCityRaw) {
      const city = row.city?.trim();
      if (!city) continue;
      const key = city.toLowerCase();
      const entry = cityMap.get(key) ?? { city, owners: 0, workers: 0, events: 0 };
      entry.events += row._count._all;
      cityMap.set(key, entry);
    }
    const topCities = Array.from(cityMap.values())
      .sort((a, b) => b.events + b.workers + b.owners - (a.events + a.workers + a.owners))
      .slice(0, 10);

    // Supply vs Demand by category
    const supplyMap = new Map<string, { category: string; workersAvailable: number; slotsNeeded: number; slotsFilled: number; avgSalary: number | null }>();
    for (const s of workerSupplyRaw) {
      supplyMap.set(s.name.toLowerCase(), {
        category: s.name,
        workersAvailable: s._count.workerAssignments,
        slotsNeeded: 0,
        slotsFilled: 0,
        avgSalary: null,
      });
    }
    for (const d of roleDemandRaw) {
      const k = d.categoryName.toLowerCase();
      const existing = supplyMap.get(k) ?? {
        category: d.categoryName,
        workersAvailable: 0,
        slotsNeeded: 0,
        slotsFilled: 0,
        avgSalary: null,
      };
      existing.slotsNeeded += d._sum.workersNeeded ?? 0;
      existing.slotsFilled += d._sum.confirmedCount ?? 0;
      existing.avgSalary = d._avg.salaryAmount ? Number(d._avg.salaryAmount) : null;
      supplyMap.set(k, existing);
    }

    const totalAttendance = attendanceByStatusRaw.reduce((acc, r) => acc + r._count._all, 0);
    const markedAttendance = attendanceByStatusRaw
      .filter((r) => r.status !== AttendanceStatus.UNMARKED)
      .reduce((acc, r) => acc + r._count._all, 0);

    const waConsumed = whatsappChallenges
      .filter((r) => r.status === 'CONSUMED' || r.status === 'VERIFIED')
      .reduce((acc, r) => acc + r._count._all, 0);

    return {
      period: { from: from.toISOString(), to: to.toISOString(), granularity },
      growth: {
        newUsers: usersInPeriod.length,
        previousNewUsers: usersPrevPeriod,
        newEvents: eventsInPeriod.length,
        previousNewEvents: eventsPrevPeriod,
        newApplications: appsInPeriod.length,
        previousNewApplications: appsPrevPeriod,
        seatFillRatePercent:
          totalSeatsNeeded > 0 ? Math.round((totalSeatsFilled / totalSeatsNeeded) * 100) : 0,
        attendanceMarkedRatePercent:
          totalAttendance > 0 ? Math.round((markedAttendance / totalAttendance) * 100) : 0,
        overdueUnmarkedAttendance: overdueUnmarkedCount,
      },
      timeSeries: {
        signups: Array.from(signupBuckets.values()).sort((a, b) => a.date.localeCompare(b.date)),
        events: Array.from(eventBuckets.values()).sort((a, b) => a.date.localeCompare(b.date)),
        applications: Array.from(appBuckets.values()).sort((a, b) => a.date.localeCompare(b.date)),
      },
      breakdowns: {
        eventsByStatus: eventsByStatusRaw.map((r) => ({ status: r.status, count: r._count._all })),
        applicationsByStatus: appsByStatusRaw.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        eventsByCategory: eventsWithCategory
          .map((c) => ({ category: c.name, count: c._count.events }))
          .sort((a, b) => b.count - a.count),
        attendanceByStatus: attendanceByStatusRaw.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        verificationChannels: [
          { channel: 'WhatsApp Inbound', count: waConsumed },
          { channel: 'SMS OTP', count: otpVerifiedCount },
        ],
        webhookOutcomes: webhookOutcomesRaw.map((r) => ({
          outcome: r.outcome,
          count: r._count._all,
        })),
        salaryByBasis: salaryStatsRaw.map((r) => ({
          salaryBasis: r.salaryBasis,
          eventCount: r._count._all,
          avgSalary: r._avg.salaryAmount ? Math.round(Number(r._avg.salaryAmount)) : 0,
          minSalary: r._min.salaryAmount ? Math.round(Number(r._min.salaryAmount)) : 0,
          maxSalary: r._max.salaryAmount ? Math.round(Number(r._max.salaryAmount)) : 0,
        })),
        topCities,
        categorySupplyDemand: Array.from(supplyMap.values())
          .sort((a, b) => b.slotsNeeded + b.workersAvailable - (a.slotsNeeded + a.workersAvailable))
          .slice(0, 12),
      },
    };
  }

  // ---- Owners ----

  async getOwners(query: AdminOwnersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortDir = query.sortDir ?? 'desc';

    const where: Prisma.UserWhereInput = {
      role: UserRole.OWNER,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.verified !== undefined ? { isMobileVerified: query.verified } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.city ? { ownerProfile: { city: { contains: query.city, mode: 'insensitive' } } } : {}),
      ...(query.q
        ? {
            OR: [
              { mobileNumber: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
              { ownerProfile: { businessName: { contains: query.q, mode: 'insensitive' } } },
              { ownerProfile: { fullName: { contains: query.q, mode: 'insensitive' } } },
              { ownerProfile: { city: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sortBy === 'businessName'
        ? { ownerProfile: { businessName: sortDir } }
        : query.sortBy === 'lastLoginAt'
          ? { lastLoginAt: sortDir }
          : { createdAt: sortDir };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          mobileNumber: true,
          email: true,
          status: true,
          isMobileVerified: true,
          failedLoginCount: true,
          lockedUntil: true,
          lastLoginAt: true,
          createdAt: true,
          ownerProfile: {
            include: { _count: { select: { events: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const items = rows.map((u) => ({
      ...u,
      mobileNumber: redactPhone(u.mobileNumber),
      isLocked: Boolean(u.lockedUntil && u.lockedUntil > new Date()),
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getOwnerById(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: UserRole.OWNER },
      select: {
        id: true,
        role: true,
        mobileNumber: true,
        email: true,
        status: true,
        isMobileVerified: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        deletedAt: true,
        createdAt: true,
        updatedAt: true,
        ownerProfile: {
          include: {
            events: {
              where: { deletedAt: null },
              orderBy: { createdAt: 'desc' },
              take: 50,
              include: {
                eventCategory: { select: { id: true, name: true } },
                _count: { select: { applications: true } },
              },
            },
          },
        },
        _count: {
          select: {
            sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
            deviceTokens: { where: { isActive: true } },
            reportsSubmitted: true,
            reportsAgainstUser: true,
          },
        },
      },
    });

    if (!user) throw new NotFoundException('Owner account not found');

    const events = user.ownerProfile?.events ?? [];
    const cancelledCount = events.filter((e) => e.status === EventStatus.CANCELLED).length;
    const totalConfirmedHired = events.reduce((acc, e) => acc + e.confirmedWorkersCount, 0);

    const [recentAuditLogs, recentReports] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { OR: [{ actorUserId: userId }, { entityId: userId }] },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.report.findMany({
        where: { OR: [{ targetUserId: userId }, { reporterUserId: userId }] },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          targetType: true,
          reason: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      ...user,
      isLocked: Boolean(user.lockedUntil && user.lockedUntil > new Date()),
      stats: {
        totalEvents: events.length,
        cancelledEvents: cancelledCount,
        cancellationRatePercent:
          events.length > 0 ? Math.round((cancelledCount / events.length) * 100) : 0,
        totalConfirmedHired,
      },
      recentAuditLogs,
      recentReports,
    };
  }

  async updateOwner(adminUserId: string, userId: string, dto: AdminUpdateOwnerDto, ip?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: UserRole.OWNER },
      include: { ownerProfile: true },
    });
    if (!user || !user.ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const updated = await this.prisma.ownerProfile.update({
      where: { id: user.ownerProfile.id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.businessName !== undefined ? { businessName: dto.businessName.trim() } : {}),
        ...(dto.businessAddress !== undefined
          ? { businessAddress: dto.businessAddress.trim() }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.state !== undefined ? { state: dto.state.trim() || null } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() || null } : {}),
        ...(dto.businessDescription !== undefined
          ? { businessDescription: dto.businessDescription.trim() || null }
          : {}),
      },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_OWNER_UPDATED',
      entityType: 'OWNER_PROFILE',
      entityId: updated.id,
      metadata: { fields: Object.keys(dto) },
      ipAddress: ip,
    });

    return updated;
  }

  // ---- Workers ----

  async getWorkers(query: AdminWorkersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortDir = query.sortDir ?? 'desc';

    const profileFilters: Prisma.WorkerProfileWhereInput = {
      ...(query.city ? { city: { contains: query.city, mode: 'insensitive' } } : {}),
      ...(query.minExperience !== undefined
        ? { experienceYears: { gte: query.minExperience } }
        : {}),
      ...(query.minCompletion !== undefined
        ? { profileCompletionPercent: { gte: query.minCompletion } }
        : {}),
      ...(query.language ? { languagesKnown: { has: query.language } } : {}),
      ...(query.categorySlug
        ? {
            categoryAssignments: {
              some: { workerCategory: { slug: query.categorySlug } },
            },
          }
        : {}),
    };

    const where: Prisma.UserWhereInput = {
      role: UserRole.WORKER,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.verified !== undefined ? { isMobileVerified: query.verified } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(Object.keys(profileFilters).length > 0 ? { workerProfile: profileFilters } : {}),
      ...(query.q
        ? {
            OR: [
              { mobileNumber: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
              { workerProfile: { fullName: { contains: query.q, mode: 'insensitive' } } },
              { workerProfile: { city: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sortBy === 'fullName'
        ? { workerProfile: { fullName: sortDir } }
        : query.sortBy === 'experienceYears'
          ? { workerProfile: { experienceYears: sortDir } }
          : query.sortBy === 'profileCompletionPercent'
            ? { workerProfile: { profileCompletionPercent: sortDir } }
            : query.sortBy === 'lastLoginAt'
              ? { lastLoginAt: sortDir }
              : { createdAt: sortDir };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          mobileNumber: true,
          email: true,
          status: true,
          isMobileVerified: true,
          failedLoginCount: true,
          lockedUntil: true,
          lastLoginAt: true,
          createdAt: true,
          workerProfile: {
            include: {
              categoryAssignments: {
                include: { workerCategory: { select: { name: true, slug: true } } },
              },
              _count: { select: { applications: true, attendances: true } },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const items = rows.map((u) => ({
      ...u,
      mobileNumber: redactPhone(u.mobileNumber),
      isLocked: Boolean(u.lockedUntil && u.lockedUntil > new Date()),
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getWorkerById(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: UserRole.WORKER },
      select: {
        id: true,
        role: true,
        mobileNumber: true,
        email: true,
        status: true,
        isMobileVerified: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        deletedAt: true,
        createdAt: true,
        updatedAt: true,
        workerProfile: {
          include: {
            categoryAssignments: {
              include: { workerCategory: true },
            },
            applications: {
              orderBy: { appliedAt: 'desc' },
              take: 50,
              include: {
                event: {
                  select: {
                    id: true,
                    title: true,
                    city: true,
                    eventDate: true,
                    status: true,
                  },
                },
                attendance: { select: { status: true, markedAt: true, notes: true } },
              },
            },
            attendances: {
              select: { status: true },
            },
          },
        },
        _count: {
          select: {
            sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
            deviceTokens: { where: { isActive: true } },
            reportsSubmitted: true,
            reportsAgainstUser: true,
          },
        },
      },
    });

    if (!user) throw new NotFoundException('Worker account not found');

    const attList = user.workerProfile?.attendances ?? [];
    const present = attList.filter((a) => a.status === AttendanceStatus.PRESENT).length;
    const absent = attList.filter((a) => a.status === AttendanceStatus.ABSENT).length;
    const unmarked = attList.filter((a) => a.status === AttendanceStatus.UNMARKED).length;
    const graded = present + absent;

    const [recentAuditLogs, recentReports] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { OR: [{ actorUserId: userId }, { entityId: userId }] },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.report.findMany({
        where: { OR: [{ targetUserId: userId }, { reporterUserId: userId }] },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          targetType: true,
          reason: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      ...user,
      isLocked: Boolean(user.lockedUntil && user.lockedUntil > new Date()),
      attendanceSummary: {
        present,
        absent,
        unmarked,
        reliabilityPercent: graded > 0 ? Math.round((present / graded) * 100) : null,
      },
      recentAuditLogs,
      recentReports,
    };
  }

  async updateWorker(adminUserId: string, userId: string, dto: AdminUpdateWorkerDto, ip?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: UserRole.WORKER },
      include: { workerProfile: true },
    });
    if (!user || !user.workerProfile) {
      throw new NotFoundException('Worker profile not found');
    }

    const updated = await this.prisma.workerProfile.update({
      where: { id: user.workerProfile.id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.currentLocation !== undefined
          ? { currentLocation: dto.currentLocation.trim() }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.state !== undefined ? { state: dto.state.trim() || null } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
      },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_WORKER_UPDATED',
      entityType: 'WORKER_PROFILE',
      entityId: updated.id,
      metadata: { fields: Object.keys(dto) },
      ipAddress: ip,
    });

    return updated;
  }

  // ---- User Lifecycle & Security Actions ----

  async revealUserContact(adminUserId: string, targetUserId: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, mobileNumber: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_PII_REVEALED',
      entityType: 'USER',
      entityId: targetUserId,
      metadata: { role: user.role },
      ipAddress: ip,
    });

    return {
      userId: user.id,
      mobileNumber: user.mobileNumber,
      email: user.email,
    };
  }

  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    dto: UpdateUserStatusDto,
    ip?: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException('Cannot modify another admin account status via this endpoint');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: targetUserId },
        data: { status: dto.status },
        select: { id: true, role: true, mobileNumber: true, status: true },
      });
      if (dto.status === AccountStatus.SUSPENDED) {
        await tx.accountSession.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.deviceToken.updateMany({
          where: { userId: targetUserId, isActive: true },
          data: { isActive: false },
        });
      }
      return u;
    });

    await this.notificationsService.sendToUser({
      userId: targetUserId,
      type: NotificationType.ACCOUNT_STATUS,
      title: 'Account Status Updated',
      body:
        dto.status === AccountStatus.SUSPENDED
          ? `Your account has been suspended. ${dto.reason || ''}`.trim()
          : 'Your account has been reactivated.',
      data: { status: dto.status },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: `ADMIN_USER_${dto.status}`,
      entityType: 'USER',
      entityId: targetUserId,
      metadata: dto.reason ? { reason: dto.reason } : undefined,
      ipAddress: ip,
    });

    return {
      ...updated,
      mobileNumber: redactPhone(updated.mobileNumber),
    };
  }

  async unlockUser(adminUserId: string, targetUserId: string, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found');

    await this.prisma.user.update({
      where: { id: targetUserId },
      data: { failedLoginCount: 0, lockedUntil: null },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_USER_UNLOCKED',
      entityType: 'USER',
      entityId: targetUserId,
      ipAddress: ip,
    });

    return { unlocked: true };
  }

  async revokeUserSessions(adminUserId: string, targetUserId: string, ip?: string) {
    const res = await this.prisma.accountSession.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_USER_SESSIONS_REVOKED',
      entityType: 'USER',
      entityId: targetUserId,
      metadata: { revokedCount: res.count },
      ipAddress: ip,
    });

    return { revokedCount: res.count };
  }

  async deactivateUser(
    adminUserId: string,
    targetUserId: string,
    dto: AdminReasonDto,
    ip?: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found');
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException('Cannot deactivate an admin account via this endpoint');
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUserId },
        data: { status: AccountStatus.DEACTIVATED, deletedAt: new Date() },
      }),
      this.prisma.accountSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.deviceToken.updateMany({
        where: { userId: targetUserId, isActive: true },
        data: { isActive: false },
      }),
    ]);

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_USER_DEACTIVATED',
      entityType: 'USER',
      entityId: targetUserId,
      metadata: { reason: dto.reason },
      ipAddress: ip,
    });

    return { deactivated: true };
  }

  async overrideMobileVerification(
    adminUserId: string,
    targetUserId: string,
    dto: ManualVerifyMobileDto,
    ip?: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { isMobileVerified: dto.verified },
      select: { id: true, isMobileVerified: true },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_MOBILE_VERIFICATION_OVERRIDE',
      entityType: 'USER',
      entityId: targetUserId,
      metadata: { verified: dto.verified, reason: dto.reason },
      ipAddress: ip,
    });

    return updated;
  }

  // ---- Events Oversight ----

  async getEvents(query: AdminEventsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortDir = query.sortDir ?? 'desc';

    const where: Prisma.EventWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { eventCategoryId: query.categoryId } : {}),
      ...(query.ownerId ? { ownerProfile: { userId: query.ownerId } } : {}),
      ...(query.city ? { city: { contains: query.city, mode: 'insensitive' } } : {}),
      ...(query.state ? { state: { contains: query.state, mode: 'insensitive' } } : {}),
      ...(query.salaryBasis ? { salaryBasis: query.salaryBasis } : {}),
      ...(query.foodAvailable !== undefined ? { foodAvailable: query.foodAvailable } : {}),
      ...(query.uniformAvailable !== undefined ? { uniformAvailable: query.uniformAvailable } : {}),
      ...(query.accommodationAvailable !== undefined
        ? { accommodationAvailable: query.accommodationAvailable }
        : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            eventDate: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { city: { contains: query.q, mode: 'insensitive' } },
              { venueName: { contains: query.q, mode: 'insensitive' } },
              { ownerProfile: { businessName: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.EventOrderByWithRelationInput =
      query.sortBy === 'eventDate'
        ? { eventDate: sortDir }
        : query.sortBy === 'salaryAmount'
          ? { salaryAmount: sortDir }
          : query.sortBy === 'workersRequired'
            ? { workersRequired: sortDir }
            : { createdAt: sortDir };

    const [itemsRaw, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          eventCategory: true,
          ownerProfile: {
            select: {
              id: true,
              userId: true,
              businessName: true,
              fullName: true,
              city: true,
            },
          },
          _count: { select: { applications: true, reports: true } },
        },
      }),
      this.prisma.event.count({ where }),
    ]);

    const items = itemsRaw
      .filter((e) =>
        query.hasOpenVacancies ? e.confirmedWorkersCount < e.workersRequired : true,
      )
      .map((e) => ({
        ...e,
        salaryAmount: Number(e.salaryAmount),
        remainingVacancies: Math.max(0, e.workersRequired - e.confirmedWorkersCount),
      }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getEventById(eventId: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        eventCategory: true,
        ownerProfile: {
          include: {
            user: {
              select: {
                id: true,
                mobileNumber: true,
                email: true,
                status: true,
                isMobileVerified: true,
              },
            },
          },
        },
        roleRequirements: { orderBy: { createdAt: 'asc' } },
        applications: {
          orderBy: { appliedAt: 'desc' },
          include: {
            workerProfile: {
              select: {
                id: true,
                userId: true,
                fullName: true,
                city: true,
                experienceYears: true,
                profileImageUrl: true,
              },
            },
            attendance: true,
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            changedByUser: { select: { id: true, role: true, email: true } },
          },
        },
        reports: {
          orderBy: { createdAt: 'desc' },
          include: {
            reporterUser: { select: { id: true, role: true, mobileNumber: true } },
          },
        },
      },
    });

    if (!event) throw new NotFoundException('Event not found');

    return {
      ...event,
      salaryAmount: Number(event.salaryAmount),
      remainingVacancies: Math.max(0, event.workersRequired - event.confirmedWorkersCount),
      ownerProfile: {
        ...event.ownerProfile,
        user: {
          ...event.ownerProfile.user,
          mobileNumber: redactPhone(event.ownerProfile.user.mobileNumber),
        },
      },
      roleRequirements: event.roleRequirements.map((r) => ({
        ...r,
        salaryAmount: Number(r.salaryAmount),
        remainingVacancies: Math.max(0, r.workersNeeded - r.confirmedCount),
      })),
      applications: event.applications.map((a) => ({
        ...a,
        appliedSalary: a.appliedSalary ? Number(a.appliedSalary) : null,
      })),
      reports: event.reports.map((r) => ({
        ...r,
        reporterUser: {
          ...r.reporterUser,
          mobileNumber: redactPhone(r.reporterUser.mobileNumber),
        },
      })),
    };
  }

  async pauseEvent(adminUserId: string, eventId: string, dto: AdminReasonDto, ip?: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: { ownerProfile: { select: { userId: true } } },
    });
    if (!event || event.deletedAt) throw new NotFoundException('Event not found');
    if (event.status !== EventStatus.PUBLISHED) {
      throw new BadRequestException('Only PUBLISHED events can be paused');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.PAUSED },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.PAUSED,
          changedByUserId: adminUserId,
          reason: `Admin paused: ${dto.reason}`,
        },
      });
      return ev;
    });

    await this.notificationsService.sendToUser({
      userId: event.ownerProfile.userId,
      type: NotificationType.EVENT_UPDATED,
      title: 'Event Paused by Admin',
      body: `Your event "${event.title}" has been paused: ${dto.reason}`,
      data: { eventId },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_PAUSED',
      entityType: 'EVENT',
      entityId: eventId,
      metadata: { reason: dto.reason },
      ipAddress: ip,
    });

    return updated;
  }

  async cancelEvent(adminUserId: string, eventId: string, dto: AdminReasonDto, ip?: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        ownerProfile: { select: { userId: true } },
        applications: {
          where: {
            status: { in: [ApplicationStatus.ACCEPTED, ApplicationStatus.PENDING] },
          },
          select: { workerProfile: { select: { userId: true } } },
        },
      },
    });
    if (!event || event.deletedAt) throw new NotFoundException('Event not found');
    if (event.status === EventStatus.CANCELLED || event.status === EventStatus.COMPLETED) {
      throw new BadRequestException(`Cannot cancel an event that is already ${event.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: {
          status: EventStatus.CANCELLED,
          cancellationReason: `Admin cancelled: ${dto.reason}`,
          cancelledAt: new Date(),
        },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: EventStatus.CANCELLED,
          changedByUserId: adminUserId,
          reason: `Admin cancelled: ${dto.reason}`,
        },
      });
      return ev;
    });

    const recipientIds = Array.from(
      new Set([
        event.ownerProfile.userId,
        ...event.applications.map((a) => a.workerProfile.userId),
      ]),
    );
    await this.notificationsService.sendToUsers({
      userIds: recipientIds,
      type: NotificationType.EVENT_CANCELLED,
      title: 'Event Cancelled by Moderation',
      body: `"${event.title}" was cancelled by Cateringzy Admin: ${dto.reason}`,
      data: { eventId },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_CANCELLED',
      entityType: 'EVENT',
      entityId: eventId,
      metadata: { reason: dto.reason, notifiedCount: recipientIds.length },
      ipAddress: ip,
    });

    return updated;
  }

  async restoreEvent(adminUserId: string, eventId: string, ip?: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    const nextStatus =
      event.status === EventStatus.PAUSED ? EventStatus.PUBLISHED : event.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const ev = await tx.event.update({
        where: { id: eventId },
        data: { deletedAt: null, status: nextStatus },
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId,
          fromStatus: event.status,
          toStatus: nextStatus,
          changedByUserId: adminUserId,
          reason: 'Admin restored event',
        },
      });
      return ev;
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_RESTORED',
      entityType: 'EVENT',
      entityId: eventId,
      ipAddress: ip,
    });

    return updated;
  }

  async softDeleteEvent(
    adminUserId: string,
    eventId: string,
    dto: AdminReasonDto,
    ip?: string,
  ) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    await this.prisma.event.update({
      where: { id: eventId },
      data: { deletedAt: new Date() },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_SOFT_DELETED',
      entityType: 'EVENT',
      entityId: eventId,
      metadata: { reason: dto.reason },
      ipAddress: ip,
    });

    return { deleted: true };
  }

  // ---- Applications & Attendance ----

  async getApplications(query: AdminApplicationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.EventApplicationWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.eventId ? { eventId: query.eventId } : {}),
      ...(query.workerId ? { workerProfile: { userId: query.workerId } } : {}),
      ...(query.ownerId ? { event: { ownerProfile: { userId: query.ownerId } } } : {}),
      ...(query.appliedRoleSlug ? { appliedRoleSlug: query.appliedRoleSlug } : {}),
      ...(query.city ? { event: { city: { contains: query.city, mode: 'insensitive' } } } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            appliedAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { event: { title: { contains: query.q, mode: 'insensitive' } } },
              { workerProfile: { fullName: { contains: query.q, mode: 'insensitive' } } },
              { appliedRoleName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [itemsRaw, total] = await Promise.all([
      this.prisma.eventApplication.findMany({
        where,
        skip,
        take: limit,
        orderBy: { appliedAt: query.sortDir ?? 'desc' },
        include: {
          event: {
            select: {
              id: true,
              title: true,
              city: true,
              eventDate: true,
              status: true,
              ownerProfile: { select: { businessName: true } },
            },
          },
          workerProfile: {
            select: { id: true, userId: true, fullName: true, city: true, experienceYears: true },
          },
          attendance: { select: { status: true, markedAt: true } },
        },
      }),
      this.prisma.eventApplication.count({ where }),
    ]);

    const items = itemsRaw.map((a) => ({
      ...a,
      appliedSalary: a.appliedSalary ? Number(a.appliedSalary) : null,
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getApplicationById(applicationId: string) {
    const app = await this.prisma.eventApplication.findUnique({
      where: { id: applicationId },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            city: true,
            eventDate: true,
            startTime: true,
            endTime: true,
            status: true,
            ownerProfile: { select: { businessName: true, fullName: true } },
          },
        },
        workerProfile: {
          select: { id: true, userId: true, fullName: true, city: true, experienceYears: true },
        },
        attendance: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedByUser: { select: { id: true, role: true, email: true } } },
        },
      },
    });
    if (!app) throw new NotFoundException('Application not found');

    return {
      ...app,
      appliedSalary: app.appliedSalary ? Number(app.appliedSalary) : null,
    };
  }

  async getAttendance(query: AdminAttendanceQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const now = new Date();

    const where: Prisma.EventAttendanceWhereInput = {
      ...(query.eventId ? { eventId: query.eventId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.city ? { event: { city: { contains: query.city, mode: 'insensitive' } } } : {}),
      ...(query.overdueUnmarkedOnly
        ? {
            status: AttendanceStatus.UNMARKED,
            event: { eventDate: { lt: now }, deletedAt: null },
          }
        : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            event: {
              eventDate: {
                ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
                ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
              },
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { event: { title: { contains: query.q, mode: 'insensitive' } } },
              { workerProfile: { fullName: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.eventAttendance.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        include: {
          event: {
            select: {
              id: true,
              title: true,
              city: true,
              eventDate: true,
              status: true,
              ownerProfile: { select: { businessName: true } },
            },
          },
          workerProfile: { select: { id: true, userId: true, fullName: true, city: true } },
          markedByUser: { select: { id: true, role: true } },
        },
      }),
      this.prisma.eventAttendance.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  // ---- Categories Master Data CRUD ----

  async getEventCategories() {
    return this.prisma.eventCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { events: true } } },
    });
  }

  async createEventCategory(adminUserId: string, dto: CreateCategoryDto, ip?: string) {
    const slug = dto.slug ? slugifyCategory(dto.slug) : slugifyCategory(dto.name);
    if (!slug) throw new BadRequestException('Invalid category name or slug');

    const exists = await this.prisma.eventCategory.findFirst({
      where: { OR: [{ name: dto.name.trim() }, { slug }] },
    });
    if (exists) throw new ConflictException('Event category with this name or slug already exists');

    const created = await this.prisma.eventCategory.create({
      data: { name: dto.name.trim(), slug, description: dto.description?.trim() || null },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_CATEGORY_CREATED',
      entityType: 'EVENT_CATEGORY',
      entityId: created.id,
      metadata: { name: created.name, slug: created.slug },
      ipAddress: ip,
    });
    return created;
  }

  async updateEventCategory(
    adminUserId: string,
    id: string,
    dto: UpdateCategoryDto,
    ip?: string,
  ) {
    const cat = await this.prisma.eventCategory.findUnique({ where: { id } });
    if (!cat) throw new NotFoundException('Event category not found');

    const updated = await this.prisma.eventCategory.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_EVENT_CATEGORY_UPDATED',
      entityType: 'EVENT_CATEGORY',
      entityId: id,
      metadata: { fields: Object.keys(dto) },
      ipAddress: ip,
    });
    return updated;
  }

  async getWorkerCategories() {
    return this.prisma.workerCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { workerAssignments: true } } },
    });
  }

  async createWorkerCategory(adminUserId: string, dto: CreateCategoryDto, ip?: string) {
    const slug = dto.slug ? slugifyCategory(dto.slug) : slugifyCategory(dto.name);
    if (!slug) throw new BadRequestException('Invalid category name or slug');

    const exists = await this.prisma.workerCategory.findFirst({
      where: { OR: [{ name: dto.name.trim() }, { slug }] },
    });
    if (exists) {
      throw new ConflictException('Worker category with this name or slug already exists');
    }

    const created = await this.prisma.workerCategory.create({
      data: { name: dto.name.trim(), slug, description: dto.description?.trim() || null },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_WORKER_CATEGORY_CREATED',
      entityType: 'WORKER_CATEGORY',
      entityId: created.id,
      metadata: { name: created.name, slug: created.slug },
      ipAddress: ip,
    });
    return created;
  }

  async updateWorkerCategory(
    adminUserId: string,
    id: string,
    dto: UpdateCategoryDto,
    ip?: string,
  ) {
    const cat = await this.prisma.workerCategory.findUnique({ where: { id } });
    if (!cat) throw new NotFoundException('Worker category not found');

    const updated = await this.prisma.workerCategory.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_WORKER_CATEGORY_UPDATED',
      entityType: 'WORKER_CATEGORY',
      entityId: id,
      metadata: { fields: Object.keys(dto) },
      ipAddress: ip,
    });
    return updated;
  }

  // ---- Safety Reports ----

  async getReports(query: AdminReportsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ReportWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { reason: { contains: query.q, mode: 'insensitive' } },
              { details: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [itemsRaw, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        include: {
          reporterUser: { select: { id: true, role: true, mobileNumber: true } },
          targetUser: { select: { id: true, role: true, mobileNumber: true, status: true } },
          targetEvent: { select: { id: true, title: true, status: true } },
        },
      }),
      this.prisma.report.count({ where }),
    ]);

    const items = itemsRaw.map((r) => ({
      ...r,
      reporterUser: { ...r.reporterUser, mobileNumber: redactPhone(r.reporterUser.mobileNumber) },
      targetUser: r.targetUser
        ? { ...r.targetUser, mobileNumber: redactPhone(r.targetUser.mobileNumber) }
        : null,
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getReportById(reportId: string) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        reporterUser: { select: { id: true, role: true, mobileNumber: true, email: true } },
        targetUser: {
          select: { id: true, role: true, mobileNumber: true, status: true, email: true },
        },
        targetEvent: {
          select: { id: true, title: true, status: true, city: true, ownerProfileId: true },
        },
        resolvedByUser: { select: { id: true, role: true, email: true } },
      },
    });
    if (!report) throw new NotFoundException('Report not found');

    const priorReportsAgainstTarget = await this.prisma.report.count({
      where: {
        id: { not: report.id },
        ...(report.targetUserId
          ? { targetUserId: report.targetUserId }
          : report.targetEventId
            ? { targetEventId: report.targetEventId }
            : { id: report.id }),
      },
    });

    return {
      ...report,
      reporterUser: {
        ...report.reporterUser,
        mobileNumber: redactPhone(report.reporterUser.mobileNumber),
      },
      targetUser: report.targetUser
        ? { ...report.targetUser, mobileNumber: redactPhone(report.targetUser.mobileNumber) }
        : null,
      priorReportsAgainstTarget,
    };
  }

  async resolveReport(
    adminUserId: string,
    reportId: string,
    dto: ResolveReportDto,
    ip?: string,
  ) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        targetUser: { select: { id: true, role: true } },
        targetEvent: {
          select: {
            id: true,
            title: true,
            status: true,
            ownerProfile: { select: { userId: true } },
          },
        },
      },
    });
    if (!report) throw new NotFoundException('Report not found');

    const isClosing =
      dto.status === ReportStatus.RESOLVED || dto.status === ReportStatus.DISMISSED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const rep = await tx.report.update({
        where: { id: reportId },
        data: {
          status: dto.status,
          adminNotes: dto.adminNotes?.trim() || report.adminNotes,
          resolvedByUserId: isClosing ? adminUserId : report.resolvedByUserId,
          resolvedAt: isClosing ? new Date() : null,
        },
      });

      if (
        dto.actionTaken === ReportActionTaken.SUSPEND_TARGET_USER &&
        report.targetUserId &&
        report.targetUser?.role !== UserRole.ADMIN
      ) {
        await tx.user.update({
          where: { id: report.targetUserId },
          data: { status: AccountStatus.SUSPENDED },
        });
        await tx.accountSession.updateMany({
          where: { userId: report.targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.deviceToken.updateMany({
          where: { userId: report.targetUserId, isActive: true },
          data: { isActive: false },
        });
      }

      if (
        dto.actionTaken === ReportActionTaken.CANCEL_TARGET_EVENT &&
        report.targetEventId &&
        report.targetEvent &&
        report.targetEvent.status !== EventStatus.CANCELLED &&
        report.targetEvent.status !== EventStatus.COMPLETED
      ) {
        await tx.event.update({
          where: { id: report.targetEventId },
          data: {
            status: EventStatus.CANCELLED,
            cancellationReason:
              dto.adminNotes?.trim() || 'Cancelled after safety report review',
            cancelledAt: new Date(),
          },
        });
        await tx.eventStatusHistory.create({
          data: {
            eventId: report.targetEventId,
            fromStatus: report.targetEvent.status,
            toStatus: EventStatus.CANCELLED,
            changedByUserId: adminUserId,
            reason: `Report #${reportId.slice(0, 8)} resolved`,
          },
        });
      }

      return rep;
    });

    if (
      dto.actionTaken === ReportActionTaken.SUSPEND_TARGET_USER &&
      report.targetUserId &&
      report.targetUser?.role !== UserRole.ADMIN
    ) {
      await this.notificationsService.sendToUser({
        userId: report.targetUserId,
        type: NotificationType.ACCOUNT_STATUS,
        title: 'Account Suspended',
        body: dto.adminNotes?.trim() || 'Your account was suspended following a report review.',
        data: { status: AccountStatus.SUSPENDED },
      });
    }

    if (
      dto.actionTaken === ReportActionTaken.CANCEL_TARGET_EVENT &&
      report.targetEvent?.ownerProfile.userId
    ) {
      await this.notificationsService.sendToUser({
        userId: report.targetEvent.ownerProfile.userId,
        type: NotificationType.EVENT_CANCELLED,
        title: 'Event Cancelled by Moderation',
        body: `Your event "${report.targetEvent.title}" was cancelled following a report review.`,
        data: { eventId: report.targetEvent.id },
      });
    }

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_REPORT_UPDATED',
      entityType: 'REPORT',
      entityId: reportId,
      metadata: { status: dto.status, actionTaken: dto.actionTaken ?? ReportActionTaken.NONE },
      ipAddress: ip,
    });

    return updated;
  }

  // ---- Verifications, OTP & WhatsApp Ops (Redacted Only) ----

  async getWhatsappMetrics() {
    return (
      this.whatsappVerificationService?.getMetrics() ?? {
        challengesStarted: 0,
        challengesVerified: 0,
        challengesConsumed: 0,
        webhookRequests: 0,
        webhookSignatureFailures: 0,
        webhookDuplicatesSkipped: 0,
        webhookSenderHidden: 0,
        webhookSenderMismatch: 0,
        webhookWrongRecipient: 0,
        rateLimitRejections: 0,
      }
    );
  }

  async getWhatsappChallenges(query: AdminWhatsappChallengesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.WhatsappVerificationChallengeWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.purpose ? { purpose: query.purpose } : {}),
      ...(query.hint ? { lastFailureHint: query.hint } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.whatsappVerificationChallenge.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        select: {
          id: true,
          userId: true,
          purpose: true,
          phoneE164: true,
          clientIp: true,
          status: true,
          lastFailureHint: true,
          matchedMessageId: true,
          expiresAt: true,
          verifiedAt: true,
          consumedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.whatsappVerificationChallenge.count({ where }),
    ]);

    const items = rows.map((r) => ({
      ...r,
      phoneMasked: redactPhone(r.phoneE164),
      phoneE164: undefined,
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getWhatsappWebhookEvents(query: AdminWebhookEventsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.WhatsappWebhookEventWhereInput = {
      ...(query.outcome ? { outcome: query.outcome } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            receivedAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.whatsappWebhookEvent.findMany({
        where,
        skip,
        take: limit,
        orderBy: { receivedAt: query.sortDir ?? 'desc' },
      }),
      this.prisma.whatsappWebhookEvent.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getOtpMetadata(query: AdminOtpQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.OtpVerificationWhereInput = {
      ...(query.purpose ? { purpose: query.purpose } : {}),
      ...(query.verified === true
        ? { verifiedAt: { not: null } }
        : query.verified === false
          ? { verifiedAt: null }
          : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.otpVerification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        select: {
          id: true,
          mobileNumber: true,
          purpose: true,
          attempts: true,
          maxAttempts: true,
          expiresAt: true,
          verifiedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.otpVerification.count({ where }),
    ]);

    const items = rows.map((r) => ({
      ...r,
      phoneMasked: redactPhone(r.mobileNumber),
      mobileNumber: undefined,
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async triggerWhatsappCleanup(adminUserId: string, ip?: string) {
    if (this.whatsappVerificationService) {
      await this.whatsappVerificationService.cleanupExpiredRecords();
    }
    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_WHATSAPP_CLEANUP_RUN',
      entityType: 'WHATSAPP_VERIFICATION',
      ipAddress: ip,
    });
    return { cleaned: true };
  }

  // ---- Notifications & Broadcast Center ----

  async getNotifications(query: AdminNotificationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { body: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        include: {
          user: { select: { id: true, role: true, mobileNumber: true } },
        },
      }),
      this.prisma.notification.count({ where }),
    ]);

    const items = rows.map((n) => ({
      ...n,
      user: { ...n.user, mobileNumber: redactPhone(n.user.mobileNumber) },
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async broadcastNotification(
    adminUserId: string,
    dto: BroadcastNotificationDto,
    ip?: string,
  ) {
    let where: Prisma.UserWhereInput;

    if (dto.audience === BroadcastAudience.SPECIFIC) {
      if (!dto.userIds || dto.userIds.length === 0) {
        throw new BadRequestException('userIds are required when audience is SPECIFIC');
      }
      where = { id: { in: dto.userIds }, deletedAt: null, status: AccountStatus.ACTIVE };
    } else {
      const roleFilter =
        dto.audience === BroadcastAudience.OWNER
          ? [UserRole.OWNER]
          : dto.audience === BroadcastAudience.WORKER
            ? [UserRole.WORKER]
            : [UserRole.OWNER, UserRole.WORKER];

      where = {
        role: { in: roleFilter },
        deletedAt: null,
        status: AccountStatus.ACTIVE,
        ...(dto.city
          ? {
              OR: [
                { ownerProfile: { city: { contains: dto.city, mode: 'insensitive' } } },
                { workerProfile: { city: { contains: dto.city, mode: 'insensitive' } } },
              ],
            }
          : {}),
      };
    }

    const targets = await this.prisma.user.findMany({
      where,
      select: { id: true },
    });

    if (dto.dryRun) {
      return { dryRun: true, recipientCount: targets.length };
    }

    const userIds = targets.map((t) => t.id);
    const chunkSize = 100;
    for (let i = 0; i < userIds.length; i += chunkSize) {
      const chunk = userIds.slice(i, i + chunkSize);
      await this.notificationsService.sendToUsers({
        userIds: chunk,
        type: dto.type ?? NotificationType.SYSTEM,
        title: dto.title.trim(),
        body: dto.body.trim(),
        data: { source: 'admin_broadcast' },
      });
    }

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_BROADCAST_SENT',
      entityType: 'NOTIFICATION',
      metadata: {
        audience: dto.audience,
        city: dto.city || null,
        recipientCount: userIds.length,
        title: dto.title.trim(),
      },
      ipAddress: ip,
    });

    return { dryRun: false, sentCount: userIds.length };
  }

  async getDeviceTokens(query: AdminDeviceTokensQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.DeviceTokenWhereInput = {
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    };

    const [rows, total, byPlatform] = await Promise.all([
      this.prisma.deviceToken.findMany({
        where,
        skip,
        take: limit,
        orderBy: { lastUsedAt: 'desc' },
        include: {
          user: { select: { id: true, role: true, mobileNumber: true } },
        },
      }),
      this.prisma.deviceToken.count({ where }),
      this.prisma.deviceToken.groupBy({
        by: ['platform', 'isActive'],
        _count: { _all: true },
      }),
    ]);

    const items = rows.map((t) => ({
      id: t.id,
      userId: t.userId,
      platform: t.platform,
      isActive: t.isActive,
      tokenPreview: maskDeviceToken(t.token),
      lastUsedAt: t.lastUsedAt,
      createdAt: t.createdAt,
      user: { ...t.user, mobileNumber: redactPhone(t.user.mobileNumber) },
    }));

    return {
      summary: byPlatform.map((r) => ({
        platform: r.platform,
        isActive: r.isActive,
        count: r._count._all,
      })),
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async pruneInactiveDeviceTokens(adminUserId: string, ip?: string) {
    const res = await this.prisma.deviceToken.deleteMany({
      where: { isActive: false },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_DEVICE_TOKENS_PRUNED',
      entityType: 'DEVICE_TOKEN',
      metadata: { deletedCount: res.count },
      ipAddress: ip,
    });

    return { deletedCount: res.count };
  }

  // ---- Sessions, Security & Audit Logs ----

  async getSessions(query: AdminSessionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.AccountSessionWhereInput = {
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.activeOnly ? { revokedAt: null, expiresAt: { gt: new Date() } } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.accountSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          userId: true,
          deviceInfo: true,
          ipAddress: true,
          expiresAt: true,
          revokedAt: true,
          createdAt: true,
          user: { select: { id: true, role: true, mobileNumber: true, status: true } },
        },
      }),
      this.prisma.accountSession.count({ where }),
    ]);

    const items = rows.map((s) => ({
      ...s,
      user: { ...s.user, mobileNumber: redactPhone(s.user.mobileNumber) },
    }));

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async revokeSession(adminUserId: string, sessionId: string, ip?: string) {
    const session = await this.prisma.accountSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');

    await this.prisma.accountSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_SESSION_REVOKED',
      entityType: 'ACCOUNT_SESSION',
      entityId: sessionId,
      metadata: { targetUserId: session.userId },
      ipAddress: ip,
    });

    return { revoked: true };
  }

  async getLockedAccounts() {
    const rows = await this.prisma.user.findMany({
      where: { lockedUntil: { gt: new Date() }, deletedAt: null },
      select: {
        id: true,
        role: true,
        mobileNumber: true,
        failedLoginCount: true,
        lockedUntil: true,
      },
      orderBy: { lockedUntil: 'desc' },
    });

    return rows.map((u) => ({
      ...u,
      mobileNumber: redactPhone(u.mobileNumber),
    }));
  }

  async getAuditLogs(query: AdminAuditLogsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { action: { contains: query.q, mode: 'insensitive' } },
              { entityType: { contains: query.q, mode: 'insensitive' } },
              { entityId: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: query.sortDir ?? 'desc' },
        include: {
          actorUser: { select: { id: true, role: true, email: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  // ---- System Health (Zero Secrets Exposed) ----

  async getSystemHealth() {
    const dbStart = Date.now();
    let databaseStatus: 'ok' | 'error' = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = 'error';
    }
    const dbLatencyMs = Date.now() - dbStart;
    const redisStatus = await this.redisService.ping();
    const mem = process.memoryUsage();

    return {
      status: databaseStatus === 'ok' ? 'ok' : 'degraded',
      nodeEnv: this.configService.get<string>('app.nodeEnv') || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      services: {
        database: { status: databaseStatus, latencyMs: dbLatencyMs },
        redis: {
          status: redisStatus,
          enabled: this.configService.get<boolean>('app.redis.enabled') === true,
        },
        firebaseFcm: {
          configured: this.notificationsService.isFirebaseConfigured(),
        },
        whatsappVerification: {
          enabled: this.whatsappVerificationService?.isEnabled() ?? false,
          challengeTtlSeconds:
            this.configService.get<number>('app.whatsapp.challengeTtlSeconds') || 600,
          retentionHours: this.configService.get<number>('app.whatsapp.retentionHours') || 24,
        },
        sms: {
          provider: this.configService.get<string>('app.otp.provider') || 'console',
        },
        storage: {
          driver: this.configService.get<string>('app.storage.driver') || 'local',
        },
        reminders: {
          leadTimeMinutes:
            this.configService.get<number>('app.reminders.leadTimeMinutes') || 60,
          pollIntervalMs:
            this.configService.get<number>('app.reminders.pollIntervalMs') || 60000,
        },
      },
      runtime: {
        nodeVersion: process.version,
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      },
    };
  }

  // ---- Safe CSV Exports ----

  async exportEntityCsv(
    adminUserId: string,
    entity: string,
    ip?: string,
  ): Promise<{ filename: string; csv: string; rowCount: number }> {
    let csv = '';
    let rowCount = 0;
    const dateStamp = new Date().toISOString().slice(0, 10);

    switch (entity) {
      case 'owners': {
        const rows = await this.prisma.user.findMany({
          where: { role: UserRole.OWNER, deletedAt: null },
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
          include: { ownerProfile: { include: { _count: { select: { events: true } } } } },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'User ID', value: (r) => r.id },
            { header: 'Business Name', value: (r) => r.ownerProfile?.businessName },
            { header: 'Owner Name', value: (r) => r.ownerProfile?.fullName },
            { header: 'Phone (Masked)', value: (r) => redactPhone(r.mobileNumber) },
            { header: 'Email', value: (r) => r.email },
            { header: 'City', value: (r) => r.ownerProfile?.city },
            { header: 'State', value: (r) => r.ownerProfile?.state },
            { header: 'Status', value: (r) => r.status },
            { header: 'Mobile Verified', value: (r) => r.isMobileVerified },
            { header: 'Events Count', value: (r) => r.ownerProfile?._count.events ?? 0 },
            { header: 'Created At', value: (r) => r.createdAt },
          ],
          rows,
        );
        break;
      }
      case 'workers': {
        const rows = await this.prisma.user.findMany({
          where: { role: UserRole.WORKER, deletedAt: null },
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
          include: { workerProfile: { include: { _count: { select: { applications: true } } } } },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'User ID', value: (r) => r.id },
            { header: 'Full Name', value: (r) => r.workerProfile?.fullName },
            { header: 'Phone (Masked)', value: (r) => redactPhone(r.mobileNumber) },
            { header: 'Email', value: (r) => r.email },
            { header: 'City', value: (r) => r.workerProfile?.city },
            { header: 'Experience (Yrs)', value: (r) => r.workerProfile?.experienceYears ?? 0 },
            { header: 'Profile %', value: (r) => r.workerProfile?.profileCompletionPercent ?? 0 },
            { header: 'Status', value: (r) => r.status },
            { header: 'Mobile Verified', value: (r) => r.isMobileVerified },
            { header: 'Applications', value: (r) => r.workerProfile?._count.applications ?? 0 },
            { header: 'Created At', value: (r) => r.createdAt },
          ],
          rows,
        );
        break;
      }
      case 'events': {
        const rows = await this.prisma.event.findMany({
          where: { deletedAt: null },
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
          include: {
            eventCategory: { select: { name: true } },
            ownerProfile: { select: { businessName: true } },
          },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'Event ID', value: (r) => r.id },
            { header: 'Title', value: (r) => r.title },
            { header: 'Category', value: (r) => r.eventCategory.name },
            { header: 'Business', value: (r) => r.ownerProfile.businessName },
            { header: 'City', value: (r) => r.city },
            { header: 'Event Date', value: (r) => r.eventDate },
            { header: 'Start Time', value: (r) => r.startTime },
            { header: 'End Time', value: (r) => r.endTime },
            { header: 'Workers Required', value: (r) => r.workersRequired },
            { header: 'Confirmed', value: (r) => r.confirmedWorkersCount },
            { header: 'Salary', value: (r) => Number(r.salaryAmount) },
            { header: 'Salary Basis', value: (r) => r.salaryBasis as SalaryBasis },
            { header: 'Status', value: (r) => r.status },
          ],
          rows,
        );
        break;
      }
      case 'applications': {
        const rows = await this.prisma.eventApplication.findMany({
          take: MAX_EXPORT_ROWS,
          orderBy: { appliedAt: 'desc' },
          include: {
            event: { select: { title: true, city: true } },
            workerProfile: { select: { fullName: true } },
          },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'Application ID', value: (r) => r.id },
            { header: 'Event', value: (r) => r.event.title },
            { header: 'City', value: (r) => r.event.city },
            { header: 'Worker', value: (r) => r.workerProfile.fullName },
            { header: 'Role', value: (r) => r.appliedRoleName },
            { header: 'Salary', value: (r) => (r.appliedSalary ? Number(r.appliedSalary) : '') },
            { header: 'Status', value: (r) => r.status },
            { header: 'Applied At', value: (r) => r.appliedAt },
          ],
          rows,
        );
        break;
      }
      case 'attendance': {
        const rows = await this.prisma.eventAttendance.findMany({
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
          include: {
            event: { select: { title: true, eventDate: true } },
            workerProfile: { select: { fullName: true } },
          },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'Attendance ID', value: (r) => r.id },
            { header: 'Event', value: (r) => r.event.title },
            { header: 'Event Date', value: (r) => r.event.eventDate },
            { header: 'Worker', value: (r) => r.workerProfile.fullName },
            { header: 'Status', value: (r) => r.status },
            { header: 'Notes', value: (r) => r.notes },
            { header: 'Marked At', value: (r) => r.markedAt },
          ],
          rows,
        );
        break;
      }
      case 'reports': {
        const rows = await this.prisma.report.findMany({
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'Report ID', value: (r) => r.id },
            { header: 'Target Type', value: (r) => r.targetType },
            { header: 'Target User ID', value: (r) => r.targetUserId },
            { header: 'Target Event ID', value: (r) => r.targetEventId },
            { header: 'Reason', value: (r) => r.reason },
            { header: 'Status', value: (r) => r.status },
            { header: 'Admin Notes', value: (r) => r.adminNotes },
            { header: 'Created At', value: (r) => r.createdAt },
          ],
          rows,
        );
        break;
      }
      case 'audit-logs': {
        const rows = await this.prisma.auditLog.findMany({
          take: MAX_EXPORT_ROWS,
          orderBy: { createdAt: 'desc' },
        });
        rowCount = rows.length;
        csv = buildCsvDocument(
          [
            { header: 'Audit ID', value: (r) => r.id },
            { header: 'Actor User ID', value: (r) => r.actorUserId },
            { header: 'Action', value: (r) => r.action },
            { header: 'Entity Type', value: (r) => r.entityType },
            { header: 'Entity ID', value: (r) => r.entityId },
            { header: 'IP Address', value: (r) => r.ipAddress },
            { header: 'Metadata', value: (r) => r.metadata },
            { header: 'Created At', value: (r) => r.createdAt },
          ],
          rows,
        );
        break;
      }
      default:
        throw new BadRequestException(`Unsupported export entity: ${entity}`);
    }

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_DATA_EXPORTED',
      entityType: entity.toUpperCase(),
      metadata: { rowCount },
      ipAddress: ip,
    });

    return {
      filename: `cateringzy-${entity}-${dateStamp}.csv`,
      csv,
      rowCount,
    };
  }
}
