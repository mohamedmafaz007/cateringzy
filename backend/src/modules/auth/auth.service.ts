import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AccountStatus,
  OtpPurpose,
  OwnerProfile,
  User,
  UserRole,
  WorkerCategory,
  WorkerProfile,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { CountryCode } from 'libphonenumber-js';
import { v4 as uuidv4 } from 'uuid';
import { AuditService } from '../../common/services/audit.service';
import {
  calculateWorkerProfileCompletion,
  normalizeMobileNumber,
  parseE164Phone,
} from '../../common/utils/phone.util';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ChangePasswordDto,
  DeactivateAccountDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterOwnerDto,
  RegisterWorkerDto,
  ResetPasswordDto,
} from './dto/auth.dto';
import { OtpService } from './otp.service';
import { WhatsappVerificationService } from './whatsapp-verification.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly otpService: OtpService,
    private readonly auditService: AuditService,
    @Optional()
    private readonly whatsappVerificationService?: WhatsappVerificationService,
  ) {}

  async sendOtp(mobileNumber: string, purpose: OtpPurpose) {
    const normalized = normalizeMobileNumber(mobileNumber);
    if (purpose === OtpPurpose.REGISTER) {
      const existing = await this.prisma.user.findUnique({
        where: { mobileNumber: normalized },
      });
      if (existing && !existing.deletedAt) {
        throw new ConflictException('An account with this mobile number already exists');
      }
    }
    return this.otpService.sendOtp(normalized, purpose);
  }

  async verifyOtp(mobileNumber: string, purpose: OtpPurpose, otp: string) {
    const normalized = normalizeMobileNumber(mobileNumber);
    await this.otpService.verifyOtp(normalized, purpose, otp, true);
    if (purpose === OtpPurpose.LOGIN) {
      const existing = await this.prisma.user.findUnique({
        where: { mobileNumber: normalized },
      });
      if (existing && !existing.deletedAt && !existing.isMobileVerified) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { isMobileVerified: true },
        });
      }
    }
    return { verified: true, mobileNumber: normalized };
  }

  async registerOwner(dto: RegisterOwnerDto, ipAddress?: string) {
    const mobileNumber = this.resolveRegistrationPhone(dto.mobileNumber, dto.countryCode);
    const email = dto.email?.trim().toLowerCase() || null;
    const usingWhatsapp = Boolean(dto.whatsappChallengeId || dto.whatsappSessionToken);

    if (usingWhatsapp && (!dto.whatsappChallengeId || !dto.whatsappSessionToken)) {
      throw new BadRequestException('Incomplete WhatsApp verification session credentials');
    }

    await this.ensureUniqueCredentials(mobileNumber, email);

    let isMobileVerified = usingWhatsapp;
    if (!usingWhatsapp) {
      if (dto.otp) {
        await this.otpService.verifyOtp(mobileNumber, OtpPurpose.REGISTER, dto.otp, true);
        isMobileVerified = true;
      } else {
        // Also check if user verified OTP just before submitting registration
        const recentVerified = await this.prisma.otpVerification.findFirst({
          where: {
            mobileNumber,
            purpose: OtpPurpose.REGISTER,
            verifiedAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
          },
        });
        isMobileVerified = Boolean(recentVerified);
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: UserRole.OWNER,
          mobileNumber,
          email,
          passwordHash,
          isMobileVerified,
          status: AccountStatus.ACTIVE,
          lastLoginAt: new Date(),
        },
      });

      if (usingWhatsapp && dto.whatsappChallengeId && dto.whatsappSessionToken) {
        if (!this.whatsappVerificationService) {
          throw new BadRequestException('WhatsApp verification service is unavailable');
        }
        await this.whatsappVerificationService.consumeVerifiedChallengeTx(tx, {
          challengeId: dto.whatsappChallengeId,
          sessionToken: dto.whatsappSessionToken,
          purpose: OtpPurpose.REGISTER,
          expectedPhoneE164: mobileNumber,
          consumedByUserId: user.id,
        });
      }

      const ownerProfile = await tx.ownerProfile.create({
        data: {
          userId: user.id,
          fullName: dto.fullName.trim(),
          businessName: dto.businessName.trim(),
          businessAddress: dto.businessAddress.trim(),
          city: dto.city?.trim() || null,
          state: dto.state?.trim() || null,
          postalCode: dto.postalCode?.trim() || null,
          profileImageUrl: dto.profileImageUrl || null,
        },
      });

      return { user, ownerProfile };
    });

    const tokens = await this.createSessionAndTokens(
      createdUser.user.id,
      UserRole.OWNER,
      mobileNumber,
      undefined,
      ipAddress,
    );

    await this.auditService.log({
      actorUserId: createdUser.user.id,
      action: 'OWNER_REGISTERED',
      entityType: 'USER',
      entityId: createdUser.user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: this.formatUserResponse(createdUser.user, createdUser.ownerProfile, null),
    };
  }

  async registerWorker(dto: RegisterWorkerDto, ipAddress?: string) {
    const mobileNumber = this.resolveRegistrationPhone(dto.mobileNumber, dto.countryCode);
    const email = dto.email?.trim().toLowerCase() || null;
    const usingWhatsapp = Boolean(dto.whatsappChallengeId || dto.whatsappSessionToken);

    if (usingWhatsapp && (!dto.whatsappChallengeId || !dto.whatsappSessionToken)) {
      throw new BadRequestException('Incomplete WhatsApp verification session credentials');
    }

    await this.ensureUniqueCredentials(mobileNumber, email);

    let isMobileVerified = usingWhatsapp;
    if (!usingWhatsapp) {
      if (dto.otp) {
        await this.otpService.verifyOtp(mobileNumber, OtpPurpose.REGISTER, dto.otp, true);
        isMobileVerified = true;
      } else {
        const recentVerified = await this.prisma.otpVerification.findFirst({
          where: {
            mobileNumber,
            purpose: OtpPurpose.REGISTER,
            verifiedAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
          },
        });
        isMobileVerified = Boolean(recentVerified);
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    // Resolve worker categories by slug or id
    const categorySlugsOrIds = dto.preferredCategories ?? [];
    const matchedCategories =
      categorySlugsOrIds.length > 0
        ? await this.prisma.workerCategory.findMany({
            where: {
              isActive: true,
              OR: [
                { slug: { in: categorySlugsOrIds } },
                {
                  id: {
                    in: categorySlugsOrIds.filter((v) =>
                      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
                    ),
                  },
                },
              ],
            },
          })
        : [];

    const dob = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    const computedAge =
      dto.age ??
      (dob
        ? Math.max(18, Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000)))
        : null);

    const completion = calculateWorkerProfileCompletion({
      fullName: dto.fullName,
      profileImageUrl: dto.profileImageUrl,
      dateOfBirth: dob,
      age: computedAge,
      currentLocation: dto.currentLocation,
      city: dto.city,
      address: dto.address,
      previousExperience: dto.previousExperience,
      languagesKnown: dto.languagesKnown,
      categoryCount: matchedCategories.length,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: UserRole.WORKER,
          mobileNumber,
          email,
          passwordHash,
          isMobileVerified,
          status: AccountStatus.ACTIVE,
          lastLoginAt: new Date(),
        },
      });

      if (usingWhatsapp && dto.whatsappChallengeId && dto.whatsappSessionToken) {
        if (!this.whatsappVerificationService) {
          throw new BadRequestException('WhatsApp verification service is unavailable');
        }
        await this.whatsappVerificationService.consumeVerifiedChallengeTx(tx, {
          challengeId: dto.whatsappChallengeId,
          sessionToken: dto.whatsappSessionToken,
          purpose: OtpPurpose.REGISTER,
          expectedPhoneE164: mobileNumber,
          consumedByUserId: user.id,
        });
      }

      const workerProfile = await tx.workerProfile.create({
        data: {
          userId: user.id,
          fullName: dto.fullName.trim(),
          profileImageUrl: dto.profileImageUrl || null,
          dateOfBirth: dob,
          age: computedAge,
          gender: dto.gender ?? null,
          currentLocation: dto.currentLocation.trim(),
          city: dto.city?.trim() || null,
          state: dto.state?.trim() || null,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          address: dto.address.trim(),
          experienceYears: dto.experienceYears ?? 0,
          previousExperience: dto.previousExperience?.trim() || null,
          languagesKnown: dto.languagesKnown ?? [],
          emergencyContactName: dto.emergencyContactName?.trim() || null,
          emergencyContactPhone: dto.emergencyContactPhone?.trim() || null,
          profileCompletionPercent: completion,
          categoryAssignments: {
            create: matchedCategories.map((c) => ({
              workerCategoryId: c.id,
            })),
          },
        },
        include: {
          categoryAssignments: { include: { workerCategory: true } },
        },
      });

      return { user, workerProfile };
    });

    const tokens = await this.createSessionAndTokens(
      created.user.id,
      UserRole.WORKER,
      mobileNumber,
      undefined,
      ipAddress,
    );

    await this.auditService.log({
      actorUserId: created.user.id,
      action: 'WORKER_REGISTERED',
      entityType: 'USER',
      entityId: created.user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: this.formatUserResponse(created.user, null, created.workerProfile),
    };
  }

  async login(dto: LoginDto, ipAddress?: string) {
    const mobileNumber = normalizeMobileNumber(dto.mobileNumber);

    let user = await this.prisma.user.findUnique({
      where: { mobileNumber },
      include: {
        ownerProfile: true,
        workerProfile: {
          include: {
            categoryAssignments: { include: { workerCategory: true } },
          },
        },
      },
    });

    if (!user) {
      const altMobile = /^[0-9]{10}$/.test(mobileNumber)
        ? `+91${mobileNumber}`
        : /^\+91[0-9]{10}$/.test(mobileNumber)
          ? mobileNumber.slice(3)
          : null;
      if (altMobile) {
        user = await this.prisma.user.findUnique({
          where: { mobileNumber: altMobile },
          include: {
            ownerProfile: true,
            workerProfile: {
              include: {
                categoryAssignments: { include: { workerCategory: true } },
              },
            },
          },
        });
      }
    }

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Invalid mobile number or password');
    }

    if (user.status === AccountStatus.SUSPENDED) {
      throw new ForbiddenException('Your account has been suspended. Please contact support.');
    }
    if (user.status === AccountStatus.DEACTIVATED) {
      throw new ForbiddenException('Your account has been deactivated.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(
        `Account temporarily locked due to multiple failed attempts. Try again in ${minutesLeft} minute(s).`,
      );
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= 5;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      throw new UnauthorizedException('Invalid mobile number or password');
    }

    if (dto.expectedRole && user.role !== dto.expectedRole) {
      throw new ForbiddenException(
        `This account is registered as a ${user.role.toLowerCase()}. Please sign in through the ${user.role.toLowerCase()} portal.`,
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const tokens = await this.createSessionAndTokens(
      user.id,
      user.role,
      user.mobileNumber,
      dto.deviceInfo,
      ipAddress,
    );

    await this.auditService.log({
      actorUserId: user.id,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: this.formatUserResponse(user, user.ownerProfile, user.workerProfile),
    };
  }

  async refreshTokens(refreshToken: string, ipAddress?: string) {
    let payload: { sub: string; sessionId: string; type: string };
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get<string>('app.jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.sessionId || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const session = await this.prisma.accountSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: true },
    });

    if (
      !session ||
      !session.user ||
      session.user.deletedAt ||
      session.user.status !== AccountStatus.ACTIVE
    ) {
      throw new UnauthorizedException('Session no longer valid');
    }

    // Refresh token reuse detection
    if (session.revokedAt || session.expiresAt < new Date()) {
      await this.prisma.accountSession.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Session revoked or expired. Please login again.');
    }

    const matches = await bcrypt.compare(
      this.hashRefreshTokenDigest(refreshToken),
      session.refreshTokenHash,
    );
    if (!matches) {
      await this.prisma.accountSession.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Token rotation conflict detected. Please login again.');
    }

    const refreshDays = this.configService.get<number>('app.jwt.refreshExpiresInDays') || 30;
    const nextRefreshExpires = new Date(Date.now() + refreshDays * 24 * 3600 * 1000);

    const nextAccessToken = this.signAccessToken(
      session.user.id,
      session.user.role,
      session.user.mobileNumber,
      session.id,
    );
    const nextRefreshToken = this.signRefreshToken(session.user.id, session.id, refreshDays);
    const nextRefreshHash = await bcrypt.hash(this.hashRefreshTokenDigest(nextRefreshToken), 10);

    await this.prisma.accountSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: nextRefreshHash,
        expiresAt: nextRefreshExpires,
        ipAddress: ipAddress || session.ipAddress,
      },
    });

    return {
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      sessionId: session.id,
    };
  }

  async logout(userId: string, sessionId: string) {
    await this.prisma.accountSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async logoutAll(userId: string) {
    const res = await this.prisma.accountSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revokedSessions: res.count };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const mobileNumber = normalizeMobileNumber(dto.mobileNumber);
    const user = await this.prisma.user.findUnique({ where: { mobileNumber } });
    if (!user || user.deletedAt) {
      throw new BadRequestException('No active account found with this mobile number');
    }
    return this.otpService.sendOtp(mobileNumber, OtpPurpose.PASSWORD_RESET);
  }

  async resetPassword(dto: ResetPasswordDto, ipAddress?: string) {
    const mobileNumber = normalizeMobileNumber(dto.mobileNumber);
    const usingWhatsapp = Boolean(dto.whatsappChallengeId && dto.whatsappSessionToken);

    if (!usingWhatsapp && !dto.otp) {
      throw new BadRequestException('Provide either an OTP code or a verified WhatsApp session');
    }

    if (!usingWhatsapp && dto.otp) {
      await this.otpService.verifyOtp(mobileNumber, OtpPurpose.PASSWORD_RESET, dto.otp, true);
    }

    const user = await this.prisma.user.findUnique({ where: { mobileNumber } });
    if (!user || user.deletedAt) {
      throw new BadRequestException('Account not found');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      if (usingWhatsapp && dto.whatsappChallengeId && dto.whatsappSessionToken) {
        if (!this.whatsappVerificationService) {
          throw new BadRequestException('WhatsApp verification service is unavailable');
        }
        await this.whatsappVerificationService.consumeVerifiedChallengeTx(tx, {
          challengeId: dto.whatsappChallengeId,
          sessionToken: dto.whatsappSessionToken,
          purpose: OtpPurpose.PASSWORD_RESET,
          expectedPhoneE164: mobileNumber,
          consumedByUserId: user.id,
        });
      }

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      });
      await tx.accountSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await this.auditService.log({
      actorUserId: user.id,
      action: 'PASSWORD_RESET',
      entityType: 'USER',
      entityId: user.id,
      ipAddress,
    });

    return { reset: true };
  }

  async changePassword(
    userId: string,
    currentSessionId: string,
    dto: ChangePasswordDto,
    ipAddress?: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException('User not found');
    }

    const matches = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      this.prisma.accountSession.updateMany({
        where: { userId, id: { not: currentSessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.log({
      actorUserId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: userId,
      ipAddress,
    });

    return { changed: true };
  }

  async deactivateAccount(userId: string, dto: DeactivateAccountDto, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException('User not found');
    }

    const matches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!matches) {
      throw new BadRequestException('Password verification failed');
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: AccountStatus.DEACTIVATED, deletedAt: new Date() },
      }),
      this.prisma.accountSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.deviceToken.updateMany({
        where: { userId },
        data: { isActive: false },
      }),
    ]);

    await this.auditService.log({
      actorUserId: userId,
      action: 'ACCOUNT_DEACTIVATED',
      entityType: 'USER',
      entityId: userId,
      metadata: dto.reason ? { reason: dto.reason } : undefined,
      ipAddress,
    });

    return { deactivated: true };
  }

  private resolveRegistrationPhone(raw: string, countryCode?: string): string {
    if (countryCode || raw.trim().startsWith('+')) {
      const parsed = parseE164Phone(
        raw,
        countryCode?.toUpperCase() as CountryCode | undefined,
      );
      if (!parsed) {
        throw new BadRequestException('Enter a valid international phone number');
      }
      return parsed.e164;
    }
    return normalizeMobileNumber(raw);
  }

  private async ensureUniqueCredentials(mobileNumber: string, email: string | null) {
    const existingMobile = await this.prisma.user.findUnique({
      where: { mobileNumber },
    });
    if (existingMobile) {
      throw new ConflictException('Mobile number is already registered');
    }
    if (email) {
      const existingEmail = await this.prisma.user.findUnique({
        where: { email },
      });
      if (existingEmail) {
        throw new ConflictException('Email address is already registered');
      }
    }
  }

  private async createSessionAndTokens(
    userId: string,
    role: UserRole,
    mobileNumber: string,
    deviceInfo?: string,
    ipAddress?: string,
  ) {
    const sessionId = uuidv4();
    const refreshDays = this.configService.get<number>('app.jwt.refreshExpiresInDays') || 30;
    const accessToken = this.signAccessToken(userId, role, mobileNumber, sessionId);
    const refreshToken = this.signRefreshToken(userId, sessionId, refreshDays);
    const refreshTokenHash = await bcrypt.hash(this.hashRefreshTokenDigest(refreshToken), 10);

    await this.prisma.accountSession.create({
      data: {
        id: sessionId,
        userId,
        refreshTokenHash,
        deviceInfo: deviceInfo || null,
        ipAddress: ipAddress || null,
        expiresAt: new Date(Date.now() + refreshDays * 24 * 3600 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken,
      sessionId,
    };
  }

  private signAccessToken(userId: string, role: UserRole, mobileNumber: string, sessionId: string) {
    return this.jwtService.sign(
      {
        sub: userId,
        role,
        mobileNumber,
        sessionId,
        type: 'access',
      },
      {
        secret: this.configService.get<string>('app.jwt.accessSecret'),
        expiresIn: this.configService.get<string>('app.jwt.accessExpiresIn') || '15m',
      },
    );
  }

  private signRefreshToken(userId: string, sessionId: string, refreshDays: number) {
    return this.jwtService.sign(
      {
        sub: userId,
        sessionId,
        type: 'refresh',
        jti: uuidv4(),
      },
      {
        secret: this.configService.get<string>('app.jwt.refreshSecret'),
        expiresIn: `${refreshDays}d`,
      },
    );
  }

  private hashRefreshTokenDigest(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  formatUserResponse(
    user: Pick<User, 'id' | 'role' | 'mobileNumber' | 'email' | 'isMobileVerified' | 'status'>,
    ownerProfile: OwnerProfile | null,
    workerProfile:
      | (WorkerProfile & {
          categoryAssignments?: Array<{ workerCategory: WorkerCategory }>;
        })
      | null,
  ) {
    return {
      id: user.id,
      role: user.role,
      mobileNumber: user.mobileNumber,
      email: user.email,
      isMobileVerified: user.isMobileVerified,
      status: user.status,
      ownerProfile: ownerProfile || undefined,
      workerProfile: workerProfile
        ? {
            ...workerProfile,
            categories: workerProfile.categoryAssignments?.map((a) => a.workerCategory) ?? [],
          }
        : undefined,
    };
  }
}
