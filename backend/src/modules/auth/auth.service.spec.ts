import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, OtpPurpose, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../../common/services/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { WhatsappVerificationService } from './whatsapp-verification.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; findFirst: jest.Mock; create: jest.Mock; update: jest.Mock };
    ownerProfile: { create: jest.Mock };
    workerProfile: { create: jest.Mock };
    workerCategory: { findMany: jest.Mock };
    otpVerification: { findFirst: jest.Mock };
    accountSession: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let otpService: { sendOtp: jest.Mock; verifyOtp: jest.Mock };
  let whatsappService: { consumeVerifiedChallengeTx: jest.Mock };
  let jwtService: JwtService;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      ownerProfile: { create: jest.fn() },
      workerProfile: { create: jest.fn() },
      workerCategory: { findMany: jest.fn() },
      otpVerification: { findFirst: jest.fn() },
      accountSession: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    otpService = {
      sendOtp: jest.fn().mockResolvedValue({ otpId: 'otp-1', expiresInMinutes: 10 }),
      verifyOtp: jest.fn().mockResolvedValue(true),
    };
    whatsappService = {
      consumeVerifiedChallengeTx: jest.fn().mockResolvedValue({ id: 'wa-ch-1' }),
    };
    const configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, string | number> = {
          'app.jwt.accessSecret': 'test_access_secret_key_1234567890',
          'app.jwt.refreshSecret': 'test_refresh_secret_key_1234567890',
          'app.jwt.accessExpiresIn': '15m',
          'app.jwt.refreshExpiresInDays': 30,
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    jwtService = new JwtService();
    const auditService = { log: jest.fn() } as unknown as AuditService;

    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService,
      configService,
      otpService as unknown as OtpService,
      auditService,
      whatsappService as unknown as WhatsappVerificationService,
    );
  });

  it('rejects duplicate mobile number during owner registration', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', mobileNumber: '+919876543210' });

    await expect(
      service.registerOwner({
        fullName: 'Owner',
        businessName: 'Royal Caterers',
        mobileNumber: '+919876543210',
        password: 'Password123!',
        businessAddress: 'MG Road',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('registers an owner and returns access and refresh tokens', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.otpVerification.findFirst.mockResolvedValue({ id: 'v1', verifiedAt: new Date() });
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      role: UserRole.OWNER,
      mobileNumber: '+919876543210',
      email: 'owner@test.com',
      isMobileVerified: true,
      status: AccountStatus.ACTIVE,
    });
    prisma.ownerProfile.create.mockResolvedValue({
      id: 'owner-1',
      userId: 'user-1',
      fullName: 'Rajesh',
      businessName: 'Royal Caterers',
      businessAddress: 'MG Road',
    });
    prisma.accountSession.create.mockResolvedValue({ id: 'sess-1' });

    const res = await service.registerOwner({
      fullName: 'Rajesh',
      businessName: 'Royal Caterers',
      mobileNumber: '+919876543210',
      email: 'owner@test.com',
      password: 'Password123!',
      businessAddress: 'MG Road',
    });

    expect(res.accessToken).toBeDefined();
    expect(res.refreshToken).toBeDefined();
    expect(res.user.role).toBe(UserRole.OWNER);
    expect(res.user.ownerProfile?.businessName).toBe('Royal Caterers');
  });

  it('enforces portal role separation on login', async () => {
    const hash = await bcrypt.hash('Password123!', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: UserRole.WORKER,
      mobileNumber: '+919811111111',
      passwordHash: hash,
      status: AccountStatus.ACTIVE,
      failedLoginCount: 0,
      lockedUntil: null,
      deletedAt: null,
    });

    await expect(
      service.login({
        mobileNumber: '+919811111111',
        password: 'Password123!',
        expectedRole: UserRole.OWNER,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('increments failed login count and rejects invalid password', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: UserRole.WORKER,
      mobileNumber: '+919811111111',
      passwordHash: hash,
      status: AccountStatus.ACTIVE,
      failedLoginCount: 0,
      lockedUntil: null,
      deletedAt: null,
    });

    await expect(
      service.login({
        mobileNumber: '+919811111111',
        password: 'WrongPassword',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failedLoginCount: 1 }),
      }),
    );
  });

  it('rotates refresh token and detects reuse on revoked session', async () => {
    const refreshToken = jwtService.sign(
      { sub: 'user-1', sessionId: 'sess-1', type: 'refresh' },
      { secret: 'test_refresh_secret_key_1234567890', expiresIn: '30d' },
    );

    prisma.accountSession.findUnique.mockResolvedValue({
      id: 'sess-1',
      userId: 'user-1',
      refreshTokenHash: await bcrypt.hash(refreshToken, 10),
      revokedAt: new Date(), // already revoked!
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        id: 'user-1',
        role: UserRole.OWNER,
        mobileNumber: '+919876543210',
        status: AccountStatus.ACTIVE,
        deletedAt: null,
      },
    });

    await expect(service.refreshTokens(refreshToken)).rejects.toThrow(UnauthorizedException);
    expect(prisma.accountSession.updateMany).toHaveBeenCalled();
  });

  it('rejects reuse of rotated refresh token even for long JWTs (>72 bytes)', async () => {
    const oldToken = jwtService.sign(
      {
        sub: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        sessionId: 'sess-1',
        type: 'refresh',
        jti: 'j1',
      },
      { secret: 'test_refresh_secret_key_1234567890', expiresIn: '30d' },
    );
    const newToken = jwtService.sign(
      {
        sub: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        sessionId: 'sess-1',
        type: 'refresh',
        jti: 'j2',
      },
      { secret: 'test_refresh_secret_key_1234567890', expiresIn: '30d' },
    );

    const cryptoMod = await import('crypto');
    const newDigest = cryptoMod.createHash('sha256').update(newToken).digest('hex');

    prisma.accountSession.findUnique.mockResolvedValue({
      id: 'sess-1',
      userId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      refreshTokenHash: await bcrypt.hash(newDigest, 10),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86400000),
      user: {
        id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        role: UserRole.OWNER,
        mobileNumber: '+919876543210',
        status: AccountStatus.ACTIVE,
        deletedAt: null,
      },
    });

    await expect(service.refreshTokens(oldToken)).rejects.toThrow(UnauthorizedException);
    expect(prisma.accountSession.updateMany).toHaveBeenCalled();
  });

  it('sends OTP via OtpService for registration', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const res = await service.sendOtp('+91 98765-43210', OtpPurpose.REGISTER);
    expect(otpService.sendOtp).toHaveBeenCalledWith('+919876543210', OtpPurpose.REGISTER);
    expect(res.otpId).toBe('otp-1');
  });

  it('consumes bound WhatsApp verification challenge atomically on owner signup', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-wa-1',
      role: UserRole.OWNER,
      mobileNumber: '+919876543210',
      email: null,
      isMobileVerified: true,
      status: AccountStatus.ACTIVE,
    });
    prisma.ownerProfile.create.mockResolvedValue({
      id: 'owner-wa-1',
      userId: 'user-wa-1',
      fullName: 'Meera',
      businessName: 'Sri Annapoorna Caterers',
      businessAddress: 'Anna Nagar, Madurai',
    });
    prisma.accountSession.create.mockResolvedValue({ id: 'sess-wa-1' });

    const res = await service.registerOwner({
      fullName: 'Meera',
      businessName: 'Sri Annapoorna Caterers',
      mobileNumber: '9876543210',
      countryCode: 'IN',
      password: 'Password123!',
      businessAddress: 'Anna Nagar, Madurai',
      whatsappChallengeId: '11111111-1111-4111-8111-111111111111',
      whatsappSessionToken: 'session-token-123',
    });

    expect(whatsappService.consumeVerifiedChallengeTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        challengeId: '11111111-1111-4111-8111-111111111111',
        sessionToken: 'session-token-123',
        purpose: OtpPurpose.REGISTER,
        expectedPhoneE164: '+919876543210',
        consumedByUserId: 'user-wa-1',
      }),
    );
    expect(res.user.isMobileVerified).toBe(true);
    expect(res.user.mobileNumber).toBe('+919876543210');
  });
});
