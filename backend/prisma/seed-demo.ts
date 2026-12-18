import {
  AccountStatus,
  ApplicationStatus,
  AttendanceStatus,
  EventStatus,
  Gender,
  NotificationType,
  PrismaClient,
  SalaryBasis,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';

if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Password123!', 12);

  const eventCats = await prisma.eventCategory.findMany();
  const workerCats = await prisma.workerCategory.findMany();
  if (eventCats.length === 0 || workerCats.length === 0) {
    throw new Error('Run `npm run prisma:seed` first to populate base categories.');
  }

  const findEventCat = (slug: string) =>
    eventCats.find((c) => c.slug === slug)?.id ?? eventCats[0].id;
  const findWorkerCat = (slug: string) =>
    workerCats.find((c) => c.slug === slug)?.id ?? workerCats[0].id;

  // 1. Upsert Demo Owners
  const owner1User = await prisma.user.upsert({
    where: { mobileNumber: '+919876543210' },
    update: { status: AccountStatus.ACTIVE, deletedAt: null, isMobileVerified: true },
    create: {
      role: UserRole.OWNER,
      mobileNumber: '+919876543210',
      email: 'rajesh@royalspice.demo',
      passwordHash,
      isMobileVerified: true,
      status: AccountStatus.ACTIVE,
      ownerProfile: {
        create: {
          fullName: 'Rajesh Sharma',
          businessName: 'Royal Spice Caterers',
          businessAddress: '42 MG Road, Indiranagar, Bengaluru',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560038',
          businessDescription:
            'Full-service wedding, reception, and corporate banquet catering across Bengaluru.',
        },
      },
    },
    include: { ownerProfile: true },
  });

  const owner2User = await prisma.user.upsert({
    where: { mobileNumber: '+919876543211' },
    update: { status: AccountStatus.ACTIVE, deletedAt: null, isMobileVerified: true },
    create: {
      role: UserRole.OWNER,
      mobileNumber: '+919876543211',
      email: 'vikram@grandfeast.demo',
      passwordHash,
      isMobileVerified: true,
      status: AccountStatus.ACTIVE,
      ownerProfile: {
        create: {
          fullName: 'Vikram Nair',
          businessName: 'Grand Feast Hospitality',
          businessAddress: '18 Whitefield Main Road, Bengaluru',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560066',
          businessDescription:
            'Corporate galas, tech summits, and luxury outdoor buffet events.',
        },
      },
    },
    include: { ownerProfile: true },
  });

  // 2. Upsert Demo Workers
  const upsertWorker = async (params: {
    mobile: string;
    email: string;
    fullName: string;
    gender: Gender;
    location: string;
    lat: number;
    lng: number;
    expYears: number;
    prevExp: string;
    languages: string[];
    categorySlugs: string[];
  }) => {
    const existing = await prisma.user.findUnique({
      where: { mobileNumber: params.mobile },
      include: { workerProfile: true },
    });
    if (existing?.workerProfile) {
      return existing;
    }

    return prisma.user.create({
      data: {
        role: UserRole.WORKER,
        mobileNumber: params.mobile,
        email: params.email,
        passwordHash,
        isMobileVerified: true,
        status: AccountStatus.ACTIVE,
        workerProfile: {
          create: {
            fullName: params.fullName,
            age: 25,
            gender: params.gender,
            currentLocation: params.location,
            city: 'Bengaluru',
            state: 'Karnataka',
            latitude: params.lat,
            longitude: params.lng,
            address: `${params.location}, Bengaluru, Karnataka`,
            experienceYears: params.expYears,
            previousExperience: params.prevExp,
            languagesKnown: params.languages,
            profileCompletionPercent: 88,
            categoryAssignments: {
              create: params.categorySlugs.map((slug) => ({
                workerCategoryId: findWorkerCat(slug),
              })),
            },
          },
        },
      },
      include: { workerProfile: true },
    });
  };

  const worker1 = await upsertWorker({
    mobile: '+919811122233',
    email: 'arjun@worker.demo',
    fullName: 'Arjun Verma',
    gender: Gender.MALE,
    location: 'Koramangala, Bengaluru',
    lat: 12.9352,
    lng: 77.6245,
    expYears: 3,
    prevExp: '3 years serving luxury weddings, corporate buffets, and VIP dining tables.',
    languages: ['English', 'Hindi', 'Kannada'],
    categorySlugs: ['buffet-server', 'table-steward'],
  });

  const worker2 = await upsertWorker({
    mobile: '+919811122234',
    email: 'priya@worker.demo',
    fullName: 'Priya Nair',
    gender: Gender.FEMALE,
    location: 'Indiranagar, Bengaluru',
    lat: 12.9784,
    lng: 77.6408,
    expYears: 4,
    prevExp: '4 years as Floor Captain and VIP welcome beverage host.',
    languages: ['English', 'Malayalam', 'Hindi'],
    categorySlugs: ['head-captain', 'beverage-server'],
  });

  const worker3 = await upsertWorker({
    mobile: '+919811122235',
    email: 'karthik@worker.demo',
    fullName: 'Karthik Gowda',
    gender: Gender.MALE,
    location: 'Jayanagar, Bengaluru',
    lat: 12.9308,
    lng: 77.5838,
    expYears: 2,
    prevExp: '2 years handling live dosa/chaat counters and wedding buffet lines.',
    languages: ['Kannada', 'English', 'Tamil'],
    categorySlugs: ['buffet-server', 'live-counter-chef'],
  });

  const owner1ProfileId = owner1User.ownerProfile!.id;
  const owner2ProfileId = owner2User.ownerProfile!.id;
  const w1ProfileId = worker1.workerProfile!.id;
  const w2ProfileId = worker2.workerProfile!.id;
  const w3ProfileId = worker3.workerProfile!.id;

  // Avoid duplicating demo events if already seeded
  const existingDemoEvents = await prisma.event.count({
    where: { ownerProfileId: { in: [owner1ProfileId, owner2ProfileId] } },
  });

  if (existingDemoEvents > 0) {
    console.log('Demo events already exist in Neon DB. Demo accounts verified.');
    return;
  }

  const daysFromNow = (days: number) => {
    const d = new Date(Date.now() + days * 86400000);
    d.setUTCHours(0, 0, 0, 0);
    return d;
  };

  // Event 1: Upcoming Published (Arjun ACCEPTED, Priya PENDING, Karthik PENDING)
  const ev1 = await prisma.event.create({
    data: {
      ownerProfileId: owner1ProfileId,
      eventCategoryId: findEventCat('wedding-marriage'),
      title: 'Royal Palace Wedding Reception',
      description:
        'Evening wedding banquet for 700 guests requiring courteous buffet servers and VIP table stewards.',
      eventDate: daysFromNow(4),
      startTime: '17:00',
      endTime: '23:30',
      venueName: 'Taj West End Lawn',
      address: '25 Race Course Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      latitude: 12.9845,
      longitude: 77.5844,
      workersRequired: 20,
      confirmedWorkersCount: 1,
      workerCategoriesNeeded: ['Buffet Server', 'Table Steward / Waiter'],
      minExperienceYears: 1,
      salaryAmount: 1600,
      salaryBasis: SalaryBasis.PER_SHIFT,
      foodAvailable: true,
      uniformAvailable: true,
      accommodationAvailable: false,
      additionalInstructions: 'Report at Gate 2 by 4:30 PM. Black formal shoes required.',
      applicationClosingDate: new Date(Date.now() + 3 * 86400000),
      status: EventStatus.PUBLISHED,
      publishedAt: new Date(),
    },
  });

  // Event 2: Open Published Job (Arjun has NOT applied yet - great for Discover + Apply Now)
  const ev2 = await prisma.event.create({
    data: {
      ownerProfileId: owner2ProfileId,
      eventCategoryId: findEventCat('corporate-event'),
      title: 'Tech Summit Corporate Gala Dinner',
      description:
        'High-profile corporate networking dinner for 450 delegates with live food stations.',
      eventDate: daysFromNow(7),
      startTime: '18:00',
      endTime: '23:00',
      venueName: 'Sheraton Grand Convention Center',
      address: 'Prestige Shantiniketan, Whitefield',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560066',
      latitude: 12.9906,
      longitude: 77.7277,
      workersRequired: 15,
      confirmedWorkersCount: 0,
      workerCategoriesNeeded: ['Buffet Server', 'Welcome Drink / Mocktail Server'],
      minExperienceYears: 0,
      salaryAmount: 1800,
      salaryBasis: SalaryBasis.PER_DAY,
      foodAvailable: true,
      uniformAvailable: true,
      accommodationAvailable: true,
      additionalInstructions: 'Dinner and shuttle pickup from Metro station provided.',
      applicationClosingDate: new Date(Date.now() + 6 * 86400000),
      status: EventStatus.PUBLISHED,
      publishedAt: new Date(),
    },
  });

  // Event 3: Upcoming Published (Arjun PENDING, Priya ACCEPTED)
  const ev3 = await prisma.event.create({
    data: {
      ownerProfileId: owner1ProfileId,
      eventCategoryId: findEventCat('reception-engagement'),
      title: 'Sangeet & Mehendi Live Counters',
      description: 'Festive sangeet night with chaat, dosa, and mocktail live stations.',
      eventDate: daysFromNow(10),
      startTime: '16:30',
      endTime: '22:30',
      venueName: 'Palace Grounds Courtyard',
      address: 'Jayamahal Main Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560006',
      latitude: 12.9988,
      longitude: 77.5921,
      workersRequired: 12,
      confirmedWorkersCount: 1,
      workerCategoriesNeeded: ['Live Counter Chef', 'Head Captain / Supervisor'],
      minExperienceYears: 1,
      salaryAmount: 1400,
      salaryBasis: SalaryBasis.PER_SHIFT,
      foodAvailable: true,
      uniformAvailable: false,
      accommodationAvailable: false,
      additionalInstructions: 'White shirt and black trousers.',
      applicationClosingDate: new Date(Date.now() + 8 * 86400000),
      status: EventStatus.PUBLISHED,
      publishedAt: new Date(),
    },
  });

  // Event 4: ONGOING today (for Attendance & Complete Event testing)
  const ev4 = await prisma.event.create({
    data: {
      ownerProfileId: owner1ProfileId,
      eventCategoryId: findEventCat('corporate-event'),
      title: 'Founders Executive Lunch Buffet',
      description: 'Executive business luncheon serving 180 guests.',
      eventDate: daysFromNow(0),
      startTime: '11:30',
      endTime: '16:30',
      venueName: 'Chancery Pavilion Hall',
      address: '135 Residency Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560025',
      latitude: 12.9665,
      longitude: 77.5987,
      workersRequired: 5,
      confirmedWorkersCount: 2,
      workerCategoriesNeeded: ['Buffet Server', 'Table Steward / Waiter'],
      minExperienceYears: 0,
      salaryAmount: 1200,
      salaryBasis: SalaryBasis.PER_SHIFT,
      foodAvailable: true,
      uniformAvailable: true,
      accommodationAvailable: false,
      applicationClosingDate: new Date(Date.now() - 86400000),
      status: EventStatus.ONGOING,
      publishedAt: new Date(Date.now() - 3 * 86400000),
    },
  });

  // Event 5: DRAFT (for Owner Drafts tab)
  await prisma.event.create({
    data: {
      ownerProfileId: owner1ProfileId,
      eventCategoryId: findEventCat('outdoor-buffet-exhibition'),
      title: 'New Year Celebration Banquet (Draft)',
      description: 'Large outdoor buffet & dessert counters for 500 guests.',
      eventDate: daysFromNow(14),
      startTime: '19:00',
      endTime: '23:59',
      venueName: 'JW Marriott Lawn',
      address: 'Vittal Mallya Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      workersRequired: 18,
      confirmedWorkersCount: 0,
      workerCategoriesNeeded: ['Buffet Server', 'Dishwashing & Utility'],
      salaryAmount: 2000,
      salaryBasis: SalaryBasis.PER_SHIFT,
      foodAvailable: true,
      uniformAvailable: true,
      accommodationAvailable: false,
      applicationClosingDate: new Date(Date.now() + 12 * 86400000),
      status: EventStatus.DRAFT,
    },
  });

  // Event 6: COMPLETED (for Owner Completed + Worker Work History)
  const ev6 = await prisma.event.create({
    data: {
      ownerProfileId: owner1ProfileId,
      eventCategoryId: findEventCat('wedding-marriage'),
      title: 'Heritage Wedding Grand Feast',
      description: 'Traditional South Indian banana-leaf and evening buffet service.',
      eventDate: daysFromNow(-8),
      startTime: '08:00',
      endTime: '16:00',
      venueName: 'Temple Tree Venue',
      address: 'Kanakapura Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560062',
      workersRequired: 10,
      confirmedWorkersCount: 2,
      workerCategoriesNeeded: ['Buffet Server', 'Head Captain / Supervisor'],
      salaryAmount: 1500,
      salaryBasis: SalaryBasis.PER_DAY,
      foodAvailable: true,
      uniformAvailable: true,
      accommodationAvailable: false,
      applicationClosingDate: new Date(Date.now() - 10 * 86400000),
      status: EventStatus.COMPLETED,
      publishedAt: new Date(Date.now() - 15 * 86400000),
      completedAt: new Date(Date.now() - 8 * 86400000),
    },
  });

  // Event 7: CANCELLED
  const ev7 = await prisma.event.create({
    data: {
      ownerProfileId: owner2ProfileId,
      eventCategoryId: findEventCat('birthday-private-party'),
      title: 'Outdoor Garden Anniversary Brunch',
      description: 'Outdoor lawn brunch party.',
      eventDate: daysFromNow(2),
      startTime: '10:00',
      endTime: '15:00',
      venueName: 'Lavelle Garden Club',
      address: 'Lavelle Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      workersRequired: 6,
      confirmedWorkersCount: 0,
      workerCategoriesNeeded: ['Table Steward / Waiter'],
      salaryAmount: 1100,
      salaryBasis: SalaryBasis.PER_SHIFT,
      foodAvailable: true,
      uniformAvailable: false,
      accommodationAvailable: false,
      applicationClosingDate: new Date(Date.now() + 86400000),
      status: EventStatus.CANCELLED,
      cancellationReason: 'Heavy rain forecast at outdoor garden venue; rescheduled indoors.',
      publishedAt: new Date(Date.now() - 2 * 86400000),
      cancelledAt: new Date(),
    },
  });

  // Applications & Attendance
  const appEv1W1 = await prisma.eventApplication.create({
    data: {
      eventId: ev1.id,
      workerProfileId: w1ProfileId,
      status: ApplicationStatus.ACCEPTED,
      coverNote: 'Experienced in luxury wedding receptions.',
      reviewedAt: new Date(),
    },
  });
  await prisma.eventAttendance.create({
    data: {
      eventId: ev1.id,
      applicationId: appEv1W1.id,
      workerProfileId: w1ProfileId,
      status: AttendanceStatus.UNMARKED,
    },
  });

  await prisma.eventApplication.createMany({
    data: [
      {
        eventId: ev1.id,
        workerProfileId: w2ProfileId,
        status: ApplicationStatus.PENDING,
        coverNote: 'Available for floor supervision.',
      },
      {
        eventId: ev1.id,
        workerProfileId: w3ProfileId,
        status: ApplicationStatus.PENDING,
        coverNote: 'Ready for buffet service shift.',
      },
      {
        eventId: ev3.id,
        workerProfileId: w1ProfileId,
        status: ApplicationStatus.PENDING,
        coverNote: 'Would love to join the evening shift.',
      },
      {
        eventId: ev7.id,
        workerProfileId: w1ProfileId,
        status: ApplicationStatus.REJECTED,
        rejectionReason: 'Event cancelled due to weather.',
        reviewedAt: new Date(),
      },
    ],
  });

  const appEv3W2 = await prisma.eventApplication.create({
    data: {
      eventId: ev3.id,
      workerProfileId: w2ProfileId,
      status: ApplicationStatus.ACCEPTED,
      reviewedAt: new Date(),
    },
  });
  await prisma.eventAttendance.create({
    data: {
      eventId: ev3.id,
      applicationId: appEv3W2.id,
      workerProfileId: w2ProfileId,
      status: AttendanceStatus.UNMARKED,
    },
  });

  // Ongoing Event 4 Attendance (1 Present, 1 Unmarked)
  const appEv4W1 = await prisma.eventApplication.create({
    data: {
      eventId: ev4.id,
      workerProfileId: w1ProfileId,
      status: ApplicationStatus.ACCEPTED,
      reviewedAt: new Date(Date.now() - 86400000),
    },
  });
  const appEv4W3 = await prisma.eventApplication.create({
    data: {
      eventId: ev4.id,
      workerProfileId: w3ProfileId,
      status: ApplicationStatus.ACCEPTED,
      reviewedAt: new Date(Date.now() - 86400000),
    },
  });
  await prisma.eventAttendance.createMany({
    data: [
      {
        eventId: ev4.id,
        applicationId: appEv4W1.id,
        workerProfileId: w1ProfileId,
        status: AttendanceStatus.PRESENT,
        markedByUserId: owner1User.id,
        markedAt: new Date(),
      },
      {
        eventId: ev4.id,
        applicationId: appEv4W3.id,
        workerProfileId: w3ProfileId,
        status: AttendanceStatus.UNMARKED,
      },
    ],
  });

  // Completed Event 6 Applications & Attendance
  const appEv6W1 = await prisma.eventApplication.create({
    data: {
      eventId: ev6.id,
      workerProfileId: w1ProfileId,
      status: ApplicationStatus.COMPLETED,
      reviewedAt: new Date(Date.now() - 9 * 86400000),
      completedAt: new Date(Date.now() - 8 * 86400000),
    },
  });
  const appEv6W2 = await prisma.eventApplication.create({
    data: {
      eventId: ev6.id,
      workerProfileId: w2ProfileId,
      status: ApplicationStatus.COMPLETED,
      reviewedAt: new Date(Date.now() - 9 * 86400000),
      completedAt: new Date(Date.now() - 8 * 86400000),
    },
  });
  await prisma.eventAttendance.createMany({
    data: [
      {
        eventId: ev6.id,
        applicationId: appEv6W1.id,
        workerProfileId: w1ProfileId,
        status: AttendanceStatus.PRESENT,
        markedByUserId: owner1User.id,
        markedAt: new Date(Date.now() - 8 * 86400000),
      },
      {
        eventId: ev6.id,
        applicationId: appEv6W2.id,
        workerProfileId: w2ProfileId,
        status: AttendanceStatus.PRESENT,
        markedByUserId: owner1User.id,
        markedAt: new Date(Date.now() - 8 * 86400000),
      },
    ],
  });

  // Sample Notifications for Owner #1 & Worker #1
  await prisma.notification.createMany({
    data: [
      {
        userId: owner1User.id,
        type: NotificationType.NEW_APPLICATION,
        title: 'New Worker Application',
        body: 'Priya Nair applied for "Royal Palace Wedding Reception".',
        data: { eventId: ev1.id, screen: 'owner_applications' },
      },
      {
        userId: owner1User.id,
        type: NotificationType.WORKER_CONFIRMED,
        title: 'Worker Confirmed',
        body: 'Arjun Verma is confirmed for "Royal Palace Wedding Reception" (1/20 filled).',
        data: { eventId: ev1.id, screen: 'owner_applications' },
      },
      {
        userId: worker1.id,
        type: NotificationType.APPLICATION_ACCEPTED,
        title: 'Application Accepted!',
        body: 'Congratulations! You have been confirmed for "Royal Palace Wedding Reception".',
        data: { eventId: ev1.id, screen: 'worker_my_work' },
      },
      {
        userId: worker1.id,
        type: NotificationType.NEW_EVENT_PUBLISHED,
        title: 'New Catering Job Posted!',
        body: 'Grand Feast Hospitality is hiring 15 staff for "Tech Summit Corporate Gala Dinner" in Bengaluru.',
        data: { eventId: ev2.id, screen: 'worker_event_details' },
      },
    ],
  });

  console.log('Seeded realistic Cateringzy demo data into Neon PostgreSQL!');
}

main()
  .catch((e) => {
    console.error('Demo seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

