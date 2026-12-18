import { BadRequestException, ConflictException } from '@nestjs/common';
import { ApplicationStatus, AttendanceStatus, EventStatus } from '@prisma/client';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService (Staffing & Concurrency Logic)', () => {
  let service: ApplicationsService;
  let prisma: {
    ownerProfile: { findUnique: jest.Mock };
    workerProfile: { findUnique: jest.Mock };
    event: { findFirst: jest.Mock; update: jest.Mock };
    eventRoleRequirement: { update: jest.Mock };
    eventApplication: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      groupBy: jest.Mock;
    };
    eventAttendance: { create: jest.Mock; deleteMany: jest.Mock };
    applicationStatusHistory: { create: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let notifications: { sendToUser: jest.Mock };

  beforeEach(() => {
    prisma = {
      ownerProfile: { findUnique: jest.fn() },
      workerProfile: { findUnique: jest.fn() },
      event: { findFirst: jest.fn(), update: jest.fn() },
      eventRoleRequirement: { update: jest.fn() },
      eventApplication: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      eventAttendance: { create: jest.fn(), deleteMany: jest.fn() },
      applicationStatusHistory: { create: jest.fn() },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    notifications = { sendToUser: jest.fn().mockResolvedValue(undefined) };
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    service = new ApplicationsService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      audit,
    );
  });

  it('prevents duplicate applications from the same worker for the same event', async () => {
    prisma.workerProfile.findUnique.mockResolvedValue({
      id: 'worker-1',
      fullName: 'Arjun',
      currentLocation: 'Bengaluru',
      address: '12 Cross',
    });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      title: 'Wedding',
      status: EventStatus.PUBLISHED,
      applicationClosingDate: new Date(Date.now() + 86400000),
      workersRequired: 20,
      confirmedWorkersCount: 5,
      ownerProfile: { userId: 'owner-u1', businessName: 'Royal' },
    });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      status: ApplicationStatus.PENDING,
    });

    await expect(service.applyForEvent('worker-u1', 'event-1', {})).rejects.toThrow(
      ConflictException,
    );
  });

  it('atomically accepts application, increments confirmed count, and creates attendance', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      eventId: 'event-1',
      status: ApplicationStatus.PENDING,
      workerProfile: { id: 'worker-1', userId: 'worker-u1', fullName: 'Arjun' },
    });
    prisma.$queryRaw.mockResolvedValue([
      {
        id: 'event-1',
        owner_profile_id: 'owner-1',
        title: 'Royal Reception',
        status: EventStatus.PUBLISHED,
        workers_required: 20,
        confirmed_workers_count: 19,
      },
    ]);
    prisma.event.update.mockResolvedValue({ id: 'event-1', confirmedWorkersCount: 20 });
    prisma.eventApplication.update.mockResolvedValue({
      id: 'app-1',
      status: ApplicationStatus.ACCEPTED,
    });

    const res = await service.acceptApplication('owner-u1', 'app-1');

    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: 'event-1' },
      data: { confirmedWorkersCount: 20 },
    });
    expect(prisma.eventAttendance.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventId: 'event-1',
        applicationId: 'app-1',
        workerProfileId: 'worker-1',
        status: AttendanceStatus.UNMARKED,
      }),
    });
    expect(res.vacancies.remainingVacancies).toBe(0);
    expect(notifications.sendToUser).toHaveBeenCalled();
  });

  it('blocks additional acceptance when confirmed workers reach workersRequired (20/20)', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-21',
      eventId: 'event-1',
      status: ApplicationStatus.PENDING,
      workerProfile: { id: 'worker-21', userId: 'worker-u21', fullName: 'Extra' },
    });
    prisma.$queryRaw.mockResolvedValue([
      {
        id: 'event-1',
        owner_profile_id: 'owner-1',
        title: 'Royal Reception',
        status: EventStatus.PUBLISHED,
        workers_required: 20,
        confirmed_workers_count: 20,
      },
    ]);

    await expect(service.acceptApplication('owner-u1', 'app-21')).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.event.update).not.toHaveBeenCalled();
  });

  it('prevents direct withdrawal of an accepted application without formal cancellation', async () => {
    prisma.workerProfile.findUnique.mockResolvedValue({ id: 'worker-1', fullName: 'Arjun' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      workerProfileId: 'worker-1',
      status: ApplicationStatus.ACCEPTED,
      event: { ownerProfile: { userId: 'owner-u1' } },
    });

    await expect(service.withdrawPendingApplication('worker-u1', 'app-1', {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('decrements confirmed count when accepted application is cancelled via formal flow', async () => {
    prisma.workerProfile.findUnique.mockResolvedValue({ id: 'worker-1', fullName: 'Arjun' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      eventId: 'event-1',
      workerProfileId: 'worker-1',
      status: ApplicationStatus.ACCEPTED,
      event: {
        id: 'event-1',
        title: 'Royal Reception',
        status: EventStatus.PUBLISHED,
        ownerProfile: { userId: 'owner-u1' },
      },
    });
    prisma.$queryRaw.mockResolvedValue([{ id: 'event-1', confirmed_workers_count: 20 }]);
    prisma.eventApplication.update.mockResolvedValue({
      id: 'app-1',
      status: ApplicationStatus.WITHDRAWN,
    });

    const res = await service.cancelAcceptedApplication('worker-u1', 'app-1', {
      reason: 'Medical emergency in family',
    });

    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: 'event-1' },
      data: { confirmedWorkersCount: 19 },
    });
    expect(prisma.eventAttendance.deleteMany).toHaveBeenCalledWith({
      where: { applicationId: 'app-1' },
    });
    expect(res.status).toBe(ApplicationStatus.WITHDRAWN);
  });

  it('shows full mobile number and direct contact for PENDING applicants on owner review', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      ownerProfileId: 'owner-1',
      title: 'Royal Reception',
      status: EventStatus.PUBLISHED,
      workersRequired: 20,
      confirmedWorkersCount: 5,
    });
    prisma.eventApplication.findMany.mockResolvedValue([
      {
        id: 'app-pending',
        eventId: 'event-1',
        status: ApplicationStatus.PENDING,
        coverNote: null,
        rejectionReason: null,
        withdrawalReason: null,
        appliedAt: new Date(),
        reviewedAt: null,
        attendance: null,
        workerProfile: {
          id: 'wp-1',
          userId: 'wu-1',
          fullName: 'Arun Kumar',
          profileImageUrl: null,
          experienceYears: 3,
          previousExperience: null,
          currentLocation: 'Chennai',
          city: 'Chennai',
          languagesKnown: ['Tamil'],
          user: { mobileNumber: '+919811122233' },
          categoryAssignments: [],
        },
      },
      {
        id: 'app-rejected',
        eventId: 'event-1',
        status: ApplicationStatus.REJECTED,
        coverNote: null,
        rejectionReason: 'Full',
        withdrawalReason: null,
        appliedAt: new Date(),
        reviewedAt: new Date(),
        attendance: null,
        workerProfile: {
          id: 'wp-2',
          userId: 'wu-2',
          fullName: 'Bala',
          profileImageUrl: null,
          experienceYears: 1,
          previousExperience: null,
          currentLocation: 'Chennai',
          city: 'Chennai',
          languagesKnown: ['Tamil'],
          user: { mobileNumber: '+919899988877' },
          categoryAssignments: [],
        },
      },
    ]);

    const res = await service.getEventApplications('owner-u1', 'event-1', {});
    expect(res.applications[0].worker.mobileNumber).toBe('+919811122233');
    expect(res.applications[0].worker.canContactDirectly).toBe(true);
    expect(res.applications[1].worker.mobileNumber).toBeNull();
    expect(res.applications[1].worker.canContactDirectly).toBe(false);
  });

  it('requires choosing a work category when multiple roles exist and stores category salary', async () => {
    prisma.workerProfile.findUnique.mockResolvedValue({
      id: 'worker-1',
      fullName: 'Arjun',
      currentLocation: 'Madurai',
      address: '12 Cross',
    });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      title: 'Grand Wedding',
      status: EventStatus.PUBLISHED,
      applicationClosingDate: new Date(Date.now() + 86400000),
      workersRequired: 8,
      confirmedWorkersCount: 1,
      ownerProfile: { userId: 'owner-u1', businessName: 'Royal' },
      roleRequirements: [
        {
          categorySlug: 'buffet-server',
          categoryName: 'Buffet Server',
          workersNeeded: 5,
          confirmedCount: 1,
          salaryAmount: 650,
        },
        {
          categorySlug: 'kitchen-helper-prep',
          categoryName: 'Kitchen Helper / Prep',
          workersNeeded: 3,
          confirmedCount: 0,
          salaryAmount: 500,
        },
      ],
    });

    await expect(service.applyForEvent('worker-u1', 'event-1', {})).rejects.toThrow(
      BadRequestException,
    );

    prisma.eventApplication.findUnique.mockResolvedValue(null);
    prisma.eventApplication.create.mockResolvedValue({
      id: 'app-role-1',
      appliedRoleSlug: 'buffet-server',
      appliedRoleName: 'Buffet Server',
      appliedSalary: 650,
    });

    const created = await service.applyForEvent('worker-u1', 'event-1', {
      appliedRoleSlug: 'buffet-server',
    });
    expect(created.appliedRoleSlug).toBe('buffet-server');
    expect(prisma.eventApplication.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        appliedRoleSlug: 'buffet-server',
        appliedRoleName: 'Buffet Server',
        appliedSalary: 650,
      }),
    });
  });

  it('blocks role acceptance when that specific category quota is full', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-role-full',
      eventId: 'event-1',
      status: ApplicationStatus.PENDING,
      appliedRoleSlug: 'buffet-server',
      appliedRoleName: 'Buffet Server',
      workerProfile: { id: 'worker-5', userId: 'worker-u5', fullName: 'Surya' },
    });
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          id: 'event-1',
          owner_profile_id: 'owner-1',
          title: 'Grand Wedding',
          status: EventStatus.PUBLISHED,
          workers_required: 8,
          confirmed_workers_count: 5,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'role-1',
          category_name: 'Buffet Server',
          workers_needed: 5,
          confirmed_count: 5,
        },
      ]);

    await expect(service.acceptApplication('owner-u1', 'app-role-full')).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.eventRoleRequirement.update).not.toHaveBeenCalled();
  });

  it('allows a rejected worker to re-apply and resets status to PENDING', async () => {
    prisma.workerProfile.findUnique.mockResolvedValue({
      id: 'worker-1',
      fullName: 'Arjun',
      currentLocation: 'Madurai',
      address: '12 Cross',
    });
    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      title: 'Grand Wedding',
      status: EventStatus.PUBLISHED,
      applicationClosingDate: new Date(Date.now() + 86400000),
      workersRequired: 10,
      confirmedWorkersCount: 2,
      ownerProfile: { userId: 'owner-u1', businessName: 'Royal' },
      roleRequirements: [],
    });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-rejected-1',
      status: ApplicationStatus.REJECTED,
    });
    prisma.eventApplication.update.mockResolvedValue({
      id: 'app-rejected-1',
      status: ApplicationStatus.PENDING,
    });

    const res = await service.applyForEvent('worker-u1', 'event-1', {});
    expect(res.status).toBe(ApplicationStatus.PENDING);
    expect(prisma.eventApplication.update).toHaveBeenCalledWith({
      where: { id: 'app-rejected-1' },
      data: expect.objectContaining({
        status: ApplicationStatus.PENDING,
        rejectionReason: null,
      }),
    });
  });

  it('allows owner to accept a previously rejected applicant and reports statusCounts', async () => {
    prisma.ownerProfile.findUnique.mockResolvedValue({ id: 'owner-1', userId: 'owner-u1' });
    prisma.eventApplication.findUnique.mockResolvedValue({
      id: 'app-rej-2',
      eventId: 'event-1',
      status: ApplicationStatus.REJECTED,
      workerProfile: { id: 'worker-2', userId: 'worker-u2', fullName: 'Bala' },
    });
    prisma.$queryRaw.mockResolvedValue([
      {
        id: 'event-1',
        owner_profile_id: 'owner-1',
        title: 'Royal Reception',
        status: EventStatus.PUBLISHED,
        workers_required: 10,
        confirmed_workers_count: 3,
      },
    ]);
    prisma.eventApplication.update.mockResolvedValue({
      id: 'app-rej-2',
      status: ApplicationStatus.ACCEPTED,
    });

    const accepted = await service.acceptApplication('owner-u1', 'app-rej-2');
    expect(accepted.vacancies.confirmedWorkersCount).toBe(4);
    expect(prisma.eventApplication.update).toHaveBeenCalledWith({
      where: { id: 'app-rej-2' },
      data: expect.objectContaining({
        status: ApplicationStatus.ACCEPTED,
        rejectionReason: null,
      }),
    });

    prisma.event.findFirst.mockResolvedValue({
      id: 'event-1',
      ownerProfileId: 'owner-1',
      title: 'Royal Reception',
      status: EventStatus.PUBLISHED,
      workersRequired: 10,
      confirmedWorkersCount: 4,
      roleRequirements: [],
    });
    prisma.eventApplication.findMany.mockResolvedValue([]);
    prisma.eventApplication.groupBy.mockResolvedValue([
      { status: ApplicationStatus.PENDING, _count: { _all: 2 } },
      { status: ApplicationStatus.ACCEPTED, _count: { _all: 4 } },
      { status: ApplicationStatus.REJECTED, _count: { _all: 3 } },
    ]);

    const summary = await service.getEventApplications('owner-u1', 'event-1', {});
    expect(summary.statusCounts).toEqual({
      pending: 2,
      accepted: 4,
      rejected: 3,
      withdrawn: 0,
      completed: 0,
      total: 9,
    });
  });
});
