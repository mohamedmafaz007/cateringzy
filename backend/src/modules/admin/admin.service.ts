import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  ApplicationStatus,
  EventStatus,
  NotificationType,
  ReportStatus,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AdminEventsQueryDto,
  AdminPaginationDto,
  ResolveReportDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  async getPlatformStats() {
    const [
      totalOwners,
      totalWorkers,
      suspendedUsers,
      totalEvents,
      publishedEvents,
      cancelledEvents,
      completedEvents,
      totalApplications,
      acceptedApplications,
      openReports,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.OWNER, deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.WORKER, deletedAt: null } }),
      this.prisma.user.count({ where: { status: AccountStatus.SUSPENDED } }),
      this.prisma.event.count({ where: { deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.CANCELLED, deletedAt: null } }),
      this.prisma.event.count({ where: { status: EventStatus.COMPLETED, deletedAt: null } }),
      this.prisma.eventApplication.count(),
      this.prisma.eventApplication.count({ where: { status: ApplicationStatus.ACCEPTED } }),
      this.prisma.report.count({
        where: { status: { in: [ReportStatus.OPEN, ReportStatus.UNDER_REVIEW] } },
      }),
    ]);

    return {
      users: { totalOwners, totalWorkers, suspendedUsers },
      events: { totalEvents, publishedEvents, cancelledEvents, completedEvents },
      applications: { totalApplications, acceptedApplications },
      reports: { openReports },
    };
  }

  async getOwners(query: AdminPaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      role: UserRole.OWNER,
      deletedAt: null,
      ...(query.q
        ? {
            OR: [
              { mobileNumber: { contains: query.q, mode: 'insensitive' as const } },
              {
                ownerProfile: {
                  businessName: { contains: query.q, mode: 'insensitive' as const },
                },
              },
              {
                ownerProfile: {
                  fullName: { contains: query.q, mode: 'insensitive' as const },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          mobileNumber: true,
          email: true,
          status: true,
          isMobileVerified: true,
          createdAt: true,
          ownerProfile: {
            include: { _count: { select: { events: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getWorkers(query: AdminPaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      role: UserRole.WORKER,
      deletedAt: null,
      ...(query.q
        ? {
            OR: [
              { mobileNumber: { contains: query.q, mode: 'insensitive' as const } },
              {
                workerProfile: {
                  fullName: { contains: query.q, mode: 'insensitive' as const },
                },
              },
              {
                workerProfile: {
                  city: { contains: query.q, mode: 'insensitive' as const },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          mobileNumber: true,
          email: true,
          status: true,
          isMobileVerified: true,
          createdAt: true,
          workerProfile: {
            include: { _count: { select: { applications: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getEvents(query: AdminEventsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' as const } },
              { city: { contains: query.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          eventCategory: true,
          ownerProfile: { select: { businessName: true, fullName: true } },
          _count: { select: { applications: true } },
        },
      }),
      this.prisma.event.count({ where }),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getApplications(query: AdminPaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.eventApplication.findMany({
        skip,
        take: limit,
        orderBy: { appliedAt: 'desc' },
        include: {
          event: { select: { id: true, title: true, eventDate: true, status: true } },
          workerProfile: { select: { id: true, fullName: true, city: true } },
        },
      }),
      this.prisma.eventApplication.count(),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async getReports(query: AdminPaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.report.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          reporterUser: { select: { id: true, role: true, mobileNumber: true } },
          targetUser: { select: { id: true, role: true, mobileNumber: true, status: true } },
          targetEvent: { select: { id: true, title: true, status: true } },
        },
      }),
      this.prisma.report.count(),
    ]);

    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 } };
  }

  async resolveReport(adminUserId: string, reportId: string, dto: ResolveReportDto) {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report) {
      throw new NotFoundException('Report not found');
    }

    const updated = await this.prisma.report.update({
      where: { id: reportId },
      data: {
        status: dto.status,
        adminNotes: dto.adminNotes?.trim() || report.adminNotes,
        resolvedByUserId:
          dto.status === ReportStatus.RESOLVED || dto.status === ReportStatus.DISMISSED
            ? adminUserId
            : report.resolvedByUserId,
        resolvedAt:
          dto.status === ReportStatus.RESOLVED || dto.status === ReportStatus.DISMISSED
            ? new Date()
            : null,
      },
    });

    await this.auditService.log({
      actorUserId: adminUserId,
      action: 'ADMIN_REPORT_UPDATED',
      entityType: 'REPORT',
      entityId: reportId,
      metadata: { status: dto.status },
    });

    return updated;
  }

  async updateUserStatus(adminUserId: string, targetUserId: string, dto: UpdateUserStatusDto) {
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
    });

    return updated;
  }
}
