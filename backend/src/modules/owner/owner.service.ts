import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationStatus, EventStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateOwnerProfileDto } from './dto/owner.dto';

@Injectable()
export class OwnerService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.ownerProfile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            mobileNumber: true,
            email: true,
            isMobileVerified: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });
    if (!profile) {
      throw new NotFoundException('Owner profile not found');
    }
    return {
      ...profile,
      profileCompletionPercent: this.computeCompletion(profile),
    };
  }

  async updateProfile(userId: string, dto: UpdateOwnerProfileDto) {
    const existing = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!existing) {
      throw new NotFoundException('Owner profile not found');
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail) {
        const conflict = await this.prisma.user.findFirst({
          where: { email: normalizedEmail, id: { not: userId } },
        });
        if (conflict) {
          throw new ConflictException('Email is already used by another account');
        }
        await this.prisma.user.update({
          where: { id: userId },
          data: { email: normalizedEmail },
        });
      }
    }

    const updated = await this.prisma.ownerProfile.update({
      where: { userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.businessName !== undefined ? { businessName: dto.businessName.trim() } : {}),
        ...(dto.businessAddress !== undefined
          ? { businessAddress: dto.businessAddress.trim() }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
        ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() } : {}),
        ...(dto.businessDescription !== undefined
          ? { businessDescription: dto.businessDescription.trim() }
          : {}),
        ...(dto.profileImageUrl !== undefined ? { profileImageUrl: dto.profileImageUrl } : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            mobileNumber: true,
            email: true,
            isMobileVerified: true,
            status: true,
          },
        },
      },
    });

    return {
      ...updated,
      profileCompletionPercent: this.computeCompletion(updated),
    };
  }

  async getDashboard(userId: string) {
    const profile = await this.prisma.ownerProfile.findUnique({ where: { userId } });
    if (!profile) {
      throw new NotFoundException('Owner profile not found');
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const events = await this.prisma.event.findMany({
      where: { ownerProfileId: profile.id, deletedAt: null },
      select: {
        id: true,
        title: true,
        eventDate: true,
        startTime: true,
        endTime: true,
        city: true,
        status: true,
        workersRequired: true,
        confirmedWorkersCount: true,
        salaryAmount: true,
        salaryBasis: true,
      },
      orderBy: { eventDate: 'asc' },
    });

    const eventIds = events.map((e) => e.id);
    const [totalApplications, pendingApplications, rejectedApplications, unreadNotifications] =
      await Promise.all([
        eventIds.length
          ? this.prisma.eventApplication.count({ where: { eventId: { in: eventIds } } })
          : 0,
        eventIds.length
          ? this.prisma.eventApplication.count({
              where: { eventId: { in: eventIds }, status: ApplicationStatus.PENDING },
            })
          : 0,
        eventIds.length
          ? this.prisma.eventApplication.count({
              where: { eventId: { in: eventIds }, status: ApplicationStatus.REJECTED },
            })
          : 0,
        this.prisma.notification.count({ where: { userId, isRead: false } }),
      ]);

    let totalPublishedEvents = 0;
    let upcomingEventsCount = 0;
    let activeEventsCount = 0;
    let completedEventsCount = 0;
    let confirmedWorkersCount = 0;
    let remainingVacanciesCount = 0;

    const upcomingEvents: typeof events = [];

    for (const ev of events) {
      if (
        ev.status === EventStatus.PUBLISHED ||
        ev.status === EventStatus.PAUSED ||
        ev.status === EventStatus.ONGOING ||
        ev.status === EventStatus.COMPLETED
      ) {
        totalPublishedEvents++;
      }
      if (
        (ev.status === EventStatus.PUBLISHED || ev.status === EventStatus.PAUSED) &&
        ev.eventDate >= todayStart
      ) {
        upcomingEventsCount++;
        if (upcomingEvents.length < 5) {
          upcomingEvents.push(ev);
        }
      }
      if (ev.status === EventStatus.PUBLISHED || ev.status === EventStatus.ONGOING) {
        activeEventsCount++;
        remainingVacanciesCount += Math.max(0, ev.workersRequired - ev.confirmedWorkersCount);
      }
      if (ev.status === EventStatus.COMPLETED) {
        completedEventsCount++;
      }
      if (ev.status !== EventStatus.CANCELLED && ev.status !== EventStatus.DRAFT) {
        confirmedWorkersCount += ev.confirmedWorkersCount;
      }
    }

    return {
      owner: {
        id: profile.id,
        fullName: profile.fullName,
        businessName: profile.businessName,
        profileImageUrl: profile.profileImageUrl,
      },
      metrics: {
        totalPublishedEvents,
        upcomingEvents: upcomingEventsCount,
        activeEvents: activeEventsCount,
        totalApplications,
        pendingApplications,
        rejectedApplications,
        confirmedWorkers: confirmedWorkersCount,
        remainingVacancies: remainingVacanciesCount,
        completedEvents: completedEventsCount,
      },
      unreadNotifications,
      upcomingEvents: upcomingEvents.map((ev) => ({
        ...ev,
        salaryAmount: Number(ev.salaryAmount),
      })),
    };
  }

  private computeCompletion(profile: {
    fullName?: string | null;
    businessName?: string | null;
    businessAddress?: string | null;
    city?: string | null;
    businessDescription?: string | null;
    profileImageUrl?: string | null;
  }): number {
    let score = 0;
    const total = 6;
    if (profile.fullName?.trim()) score++;
    if (profile.businessName?.trim()) score++;
    if (profile.businessAddress?.trim()) score++;
    if (profile.city?.trim()) score++;
    if (profile.businessDescription?.trim()) score++;
    if (profile.profileImageUrl?.trim()) score++;
    return Math.round((score / total) * 100);
  }
}
