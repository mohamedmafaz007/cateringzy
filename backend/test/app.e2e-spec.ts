import { INestApplication, ValidationPipe } from '@nestjs/common';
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
import { RedisService } from '../src/common/services/redis.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { HealthController } from '../src/modules/health/health.module';
import { OwnerController } from '../src/modules/owner/owner.controller';
import { OwnerService } from '../src/modules/owner/owner.service';
import { WorkerController } from '../src/modules/worker/worker.controller';
import { WorkerService } from '../src/modules/worker/worker.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

describe('RBAC & Security HTTP Integration (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    accountSession: {
      findUnique: jest.fn(),
    },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({})],
      controllers: [HealthController, OwnerController, WorkerController],
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'app.jwt.accessSecret' ? 'e2e_test_secret_key_1234567890' : undefined,
          },
        },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: { ping: jest.fn().mockResolvedValue('disabled') } },
        {
          provide: OwnerService,
          useValue: { getDashboard: jest.fn().mockResolvedValue({ metrics: { activeEvents: 1 } }) },
        },
        {
          provide: WorkerService,
          useValue: {
            getDashboard: jest.fn().mockResolvedValue({ summary: { pendingApplications: 2 } }),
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health is public and returns ok', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('ok');
  });

  it('blocks unauthenticated access to owner and worker dashboards with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/owner/dashboard').expect(401);
    await request(app.getHttpServer()).get('/api/v1/worker/dashboard').expect(401);
  });

  it('prevents WORKER token from accessing OWNER dashboard (403 Forbidden)', async () => {
    mockPrisma.accountSession.findUnique.mockResolvedValue({
      id: 'sess-w',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600000),
      user: {
        id: 'u-worker',
        role: UserRole.WORKER,
        mobileNumber: '+919800000001',
        status: AccountStatus.ACTIVE,
        deletedAt: null,
        workerProfile: { id: 'wp-1' },
      },
    });

    const token = jwtService.sign(
      { sub: 'u-worker', role: UserRole.WORKER, sessionId: 'sess-w', type: 'access' },
      { secret: 'e2e_test_secret_key_1234567890' },
    );

    await request(app.getHttpServer())
      .get('/api/v1/owner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/worker/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('prevents OWNER token from accessing WORKER dashboard (403 Forbidden)', async () => {
    mockPrisma.accountSession.findUnique.mockResolvedValue({
      id: 'sess-o',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600000),
      user: {
        id: 'u-owner',
        role: UserRole.OWNER,
        mobileNumber: '+919800000002',
        status: AccountStatus.ACTIVE,
        deletedAt: null,
        ownerProfile: { id: 'op-1' },
      },
    });

    const token = jwtService.sign(
      { sub: 'u-owner', role: UserRole.OWNER, sessionId: 'sess-o', type: 'access' },
      { secret: 'e2e_test_secret_key_1234567890' },
    );

    await request(app.getHttpServer())
      .get('/api/v1/worker/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/owner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
