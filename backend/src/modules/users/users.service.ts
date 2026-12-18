import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        ownerProfile: true,
        workerProfile: {
          include: {
            categoryAssignments: { include: { workerCategory: true } },
          },
        },
      },
    });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    return this.authService.formatUserResponse(user, user.ownerProfile, user.workerProfile);
  }

  async getSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.accountSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        deviceInfo: true,
        ipAddress: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    return sessions.map((s) => ({
      ...s,
      isCurrent: s.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const session = await this.prisma.accountSession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!session) {
      throw new NotFoundException('Session not found');
    }
    await this.prisma.accountSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
    return { revoked: true };
  }
}
