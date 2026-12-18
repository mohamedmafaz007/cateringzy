import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationStatus, EventStatus } from '@prisma/client';
import { calculateDistanceKm } from '../../common/utils/geo.util';
import { calculateWorkerProfileCompletion } from '../../common/utils/phone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateWorkerProfileDto } from './dto/worker.dto';

@Injectable()
export class WorkerService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.workerProfile.findUnique({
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
        categoryAssignments: {
          include: { workerCategory: true },
        },
      },
    });
    if (!profile) {
      throw new NotFoundException('Worker profile not found');
    }

    const workHistoryCount = await this.prisma.eventApplication.count({
      where: { workerProfileId: profile.id, status: ApplicationStatus.COMPLETED },
    });

    return {
      ...profile,
      categories: profile.categoryAssignments.map((a) => a.workerCategory),
      workHistoryCount,
    };
  }

  async updateProfile(userId: string, dto: UpdateWorkerProfileDto) {
    const existing = await this.prisma.workerProfile.findUnique({
      where: { userId },
      include: { categoryAssignments: true },
    });
    if (!existing) {
      throw new NotFoundException('Worker profile not found');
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

    let categoryIdsToSet: string[] | null = null;
    if (dto.preferredCategories !== undefined) {
      const matched =
        dto.preferredCategories.length > 0
          ? await this.prisma.workerCategory.findMany({
              where: {
                isActive: true,
                OR: [
                  { slug: { in: dto.preferredCategories } },
                  {
                    id: {
                      in: dto.preferredCategories.filter((v) =>
                        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
                      ),
                    },
                  },
                ],
              },
            })
          : [];
      categoryIdsToSet = matched.map((c) => c.id);
    }

    const dob = dto.dateOfBirth !== undefined ? new Date(dto.dateOfBirth) : existing.dateOfBirth;
    const computedAge =
      dto.age !== undefined
        ? dto.age
        : dob && dto.dateOfBirth !== undefined
          ? Math.max(18, Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000)))
          : existing.age;

    const categoryCount =
      categoryIdsToSet !== null ? categoryIdsToSet.length : existing.categoryAssignments.length;

    const nextCompletion = calculateWorkerProfileCompletion({
      fullName: dto.fullName ?? existing.fullName,
      profileImageUrl: dto.profileImageUrl ?? existing.profileImageUrl,
      dateOfBirth: dob,
      age: computedAge,
      currentLocation: dto.currentLocation ?? existing.currentLocation,
      city: dto.city ?? existing.city,
      address: dto.address ?? existing.address,
      previousExperience: dto.previousExperience ?? existing.previousExperience,
      languagesKnown: dto.languagesKnown ?? existing.languagesKnown,
      categoryCount,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (categoryIdsToSet !== null) {
        await tx.workerCategoryAssignment.deleteMany({
          where: { workerProfileId: existing.id },
        });
        if (categoryIdsToSet.length > 0) {
          await tx.workerCategoryAssignment.createMany({
            data: categoryIdsToSet.map((workerCategoryId) => ({
              workerProfileId: existing.id,
              workerCategoryId,
            })),
          });
        }
      }

      return tx.workerProfile.update({
        where: { id: existing.id },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.profileImageUrl !== undefined ? { profileImageUrl: dto.profileImageUrl } : {}),
          ...(dto.dateOfBirth !== undefined ? { dateOfBirth: dob } : {}),
          ...(computedAge !== null ? { age: computedAge } : {}),
          ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
          ...(dto.currentLocation !== undefined
            ? { currentLocation: dto.currentLocation.trim() }
            : {}),
          ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
          ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
          ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
          ...(dto.previousExperience !== undefined
            ? { previousExperience: dto.previousExperience.trim() }
            : {}),
          ...(dto.languagesKnown !== undefined ? { languagesKnown: dto.languagesKnown } : {}),
          ...(dto.emergencyContactName !== undefined
            ? { emergencyContactName: dto.emergencyContactName.trim() }
            : {}),
          ...(dto.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: dto.emergencyContactPhone.trim() }
            : {}),
          profileCompletionPercent: nextCompletion,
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
          categoryAssignments: { include: { workerCategory: true } },
        },
      });
    });

    return {
      ...updated,
      categories: updated.categoryAssignments.map((a) => a.workerCategory),
    };
  }

  async getDashboard(userId: string) {
    const profile = await this.prisma.workerProfile.findUnique({
      where: { userId },
      include: { categoryAssignments: { include: { workerCategory: true } } },
    });
    if (!profile) {
      throw new NotFoundException('Worker profile not found');
    }

    const now = new Date();
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const workerCategoryNames = profile.categoryAssignments.map((c) => c.workerCategory.name);
    const workerCategorySlugs = profile.categoryAssignments.map((c) => c.workerCategory.slug);
    const allPreferredTags = [...workerCategoryNames, ...workerCategorySlugs];

    const [
      pendingApplicationsCount,
      completedWorkCount,
      unreadNotificationsCount,
      upcomingAccepted,
      openEvents,
    ] = await Promise.all([
      this.prisma.eventApplication.count({
        where: { workerProfileId: profile.id, status: ApplicationStatus.PENDING },
      }),
      this.prisma.eventApplication.count({
        where: { workerProfileId: profile.id, status: ApplicationStatus.COMPLETED },
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
      this.prisma.eventApplication.findMany({
        where: {
          workerProfileId: profile.id,
          status: ApplicationStatus.ACCEPTED,
          event: {
            status: { in: [EventStatus.PUBLISHED, EventStatus.PAUSED, EventStatus.ONGOING] },
            eventDate: { gte: todayStart },
          },
        },
        include: {
          event: {
            include: {
              eventCategory: true,
              ownerProfile: { select: { businessName: true, fullName: true } },
            },
          },
        },
        orderBy: { event: { eventDate: 'asc' } },
        take: 5,
      }),
      this.prisma.event.findMany({
        where: {
          status: EventStatus.PUBLISHED,
          deletedAt: null,
          applicationClosingDate: { gte: now },
          eventDate: { gte: todayStart },
        },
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
        },
        orderBy: { publishedAt: 'desc' },
        take: 25,
      }),
    ]);

    const sanitizeListing = (ev: (typeof openEvents)[number]) => {
      const distanceKm =
        profile.latitude != null &&
        profile.longitude != null &&
        ev.latitude != null &&
        ev.longitude != null
          ? calculateDistanceKm(profile.latitude, profile.longitude, ev.latitude, ev.longitude)
          : null;
      return {
        id: ev.id,
        title: ev.title,
        eventDate: ev.eventDate,
        startTime: ev.startTime,
        endTime: ev.endTime,
        venueName: ev.venueName,
        city: ev.city,
        state: ev.state,
        salaryAmount: Number(ev.salaryAmount),
        salaryBasis: ev.salaryBasis,
        workersRequired: ev.workersRequired,
        confirmedWorkersCount: ev.confirmedWorkersCount,
        remainingVacancies: Math.max(0, ev.workersRequired - ev.confirmedWorkersCount),
        workerCategoriesNeeded: ev.workerCategoriesNeeded,
        roleRequirements: ev.roleRequirements.map((r) => ({
          id: r.id,
          categoryName: r.categoryName,
          categorySlug: r.categorySlug,
          workersNeeded: r.workersNeeded,
          confirmedCount: r.confirmedCount,
          remainingVacancies: Math.max(0, r.workersNeeded - r.confirmedCount),
          salaryAmount: Number(r.salaryAmount),
        })),
        foodAvailable: ev.foodAvailable,
        uniformAvailable: ev.uniformAvailable,
        accommodationAvailable: ev.accommodationAvailable,
        applicationClosingDate: ev.applicationClosingDate,
        eventCategory: ev.eventCategory,
        owner: ev.ownerProfile,
        distanceKm,
      };
    };

    const availableOpen = openEvents.filter((e) => e.confirmedWorkersCount < e.workersRequired);

    const recommended = availableOpen
      .filter((ev) => {
        const cityMatch = profile.city && ev.city.toLowerCase() === profile.city.toLowerCase();
        const categoryMatch =
          allPreferredTags.length > 0 &&
          ev.workerCategoriesNeeded.some((tag) =>
            allPreferredTags.some((p) => p.toLowerCase() === tag.toLowerCase()),
          );
        return cityMatch || categoryMatch;
      })
      .slice(0, 8)
      .map(sanitizeListing);

    const latestJobs = availableOpen.slice(0, 10).map(sanitizeListing);

    return {
      worker: {
        id: profile.id,
        fullName: profile.fullName,
        currentLocation: profile.currentLocation,
        city: profile.city,
        profileImageUrl: profile.profileImageUrl,
        profileCompletionPercent: profile.profileCompletionPercent,
      },
      summary: {
        pendingApplications: pendingApplicationsCount,
        upcomingAcceptedEvents: upcomingAccepted.length,
        completedWork: completedWorkCount,
        unreadNotifications: unreadNotificationsCount,
      },
      recommendedJobs: recommended.length > 0 ? recommended : latestJobs.slice(0, 5),
      latestJobs,
      upcomingAcceptedEvents: upcomingAccepted.map((app) => ({
        applicationId: app.id,
        status: app.status,
        event: {
          id: app.event.id,
          title: app.event.title,
          eventDate: app.event.eventDate,
          startTime: app.event.startTime,
          endTime: app.event.endTime,
          venueName: app.event.venueName,
          city: app.event.city,
          salaryAmount: Number(app.event.salaryAmount),
          salaryBasis: app.event.salaryBasis,
          businessName: app.event.ownerProfile.businessName,
        },
      })),
    };
  }

  async getWorkHistory(userId: string) {
    const profile = await this.prisma.workerProfile.findUnique({ where: { userId } });
    if (!profile) {
      throw new NotFoundException('Worker profile not found');
    }

    const completed = await this.prisma.eventApplication.findMany({
      where: {
        workerProfileId: profile.id,
        status: ApplicationStatus.COMPLETED,
      },
      include: {
        attendance: true,
        event: {
          include: {
            eventCategory: true,
            ownerProfile: { select: { businessName: true, fullName: true } },
          },
        },
      },
      orderBy: { completedAt: 'desc' },
    });

    return completed.map((app) => ({
      applicationId: app.id,
      completedAt: app.completedAt,
      attendanceStatus: app.attendance?.status ?? 'UNMARKED',
      event: {
        id: app.event.id,
        title: app.event.title,
        eventDate: app.event.eventDate,
        startTime: app.event.startTime,
        endTime: app.event.endTime,
        venueName: app.event.venueName,
        city: app.event.city,
        salaryAmount: Number(app.event.salaryAmount),
        salaryBasis: app.event.salaryBasis,
        businessName: app.event.ownerProfile.businessName,
        eventCategory: app.event.eventCategory.name,
      },
    }));
  }
}
