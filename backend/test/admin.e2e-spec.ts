import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { AccountStatus, UserRole } from '@prisma/client';
import * as request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { AuditService } from '../src/common/services/audit.service';
import { RedisService } from '../src/common/services/redis.service';
import { AdminController } from '../src/modules/admin/admin.controller';
import { AdminService } from '../src/modules/admin/admin.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Admin API RBAC & HTTP Integration (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    accountSession: {
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(2),
    },
    user: {
      count: jest.fn().mockResolvedValue(5),
      findMany: jest.fn().mockResolvedValue([]),
    },
    event: { count: jest.fn().mockResolvedValue(3) },
    eventApplication: { count: jest.fn().mockResolvedValue(8) },
    report: { count: jest.fn().mockResolvedValue(1) },
    deviceToken: { count: jest.fn().mockResolvedValue(4) },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({})],
      controllers: [AdminController],
      providers: [
        JwtStrategy,
        AdminService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'app.jwt.accessSecret' ? 'e2e_admin_secret_1234567890' : undefined,
          },
        },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: { ping: jest.fn().mockResolvedValue('disabled') } },
        { provide: AuditService, useValue: { log: jest.fn() } },
        {
          provide: NotificationsService,
          useValue: {
            sendToUser: jest.fn(),
            sendToUsers: jest.fn(),
            isFirebaseConfigured: jest.fn().mockReturnValue(false),
          },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  function mockSession(role: UserRole, id: string) {
    mockPrisma.accountSession.findUnique.mockResolvedValue({
      id: `sess-${id}`,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600000),
      user: {
        id,
        role,
        mobileNumber: '+919800000001',
        status: AccountStatus.ACTIVE,
        deletedAt: null,
      },
    });
    return jwtService.sign(
      { sub: id, role, sessionId: `sess-${id}`, type: 'access' },
      { secret: 'e2e_admin_secret_1234567890', expiresIn: '15m' },
    );
  }

  it('rejects unauthenticated requests to admin endpoints with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/stats').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/system/health').expect(401);
  });

  it('rejects OWNER and WORKER tokens with 403 Forbidden', async () => {
    const ownerToken = mockSession(UserRole.OWNER, 'u-owner');
    await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    const workerToken = mockSession(UserRole.WORKER, 'u-worker');
    await request(app.getHttpServer())
      .get('/api/v1/admin/system/health')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(403);
  });

  it('allows ADMIN token to fetch stats, system health, and CSV exports with no-store header', async () => {
    const adminToken = mockSession(UserRole.ADMIN, 'u-admin');

    const statsRes = await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(statsRes.headers['cache-control']).toBe('no-store');
    expect(statsRes.body.data.users.totalOwners).toBe(5);

    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/admin/system/health')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(healthRes.body.data.services.database.status).toBe('ok');

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/admin/exports/owners')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['cache-control']).toBe('no-store');
    expect(csvRes.text).toContain('User ID,Business Name');
  });

  it('returns 400 on invalid broadcast payload', async () => {
    const adminToken = mockSession(UserRole.ADMIN, 'u-admin');
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/broadcast')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ audience: 'SPECIFIC', title: 'Test', body: 'Body' })
      .expect(400);
  });
});

