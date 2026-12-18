import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { AccountStatus } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';

export interface JwtAccessPayload {
  sub: string;
  role: string;
  mobileNumber: string;
  sessionId: string;
  type: 'access';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('app.jwt.accessSecret'),
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access' || !payload.sub || !payload.sessionId) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const session = await this.prisma.accountSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            ownerProfile: { select: { id: true } },
            workerProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session has expired or been revoked');
    }

    const user = session.user;
    if (!user || user.deletedAt || user.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('Account is inactive or suspended');
    }

    return {
      userId: user.id,
      role: user.role,
      mobileNumber: user.mobileNumber,
      sessionId: session.id,
      ownerProfileId: user.ownerProfile?.id,
      workerProfileId: user.workerProfile?.id,
    };
  }
}
