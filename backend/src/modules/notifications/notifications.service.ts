import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DevicePlatform, NotificationType, Prisma } from '@prisma/client';
import * as admin from 'firebase-admin';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private firebaseInitialized = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    const projectId = this.configService.get<string>('app.firebase.projectId');
    const clientEmail = this.configService.get<string>('app.firebase.clientEmail');
    const privateKey = this.configService.get<string>('app.firebase.privateKey');

    if (projectId && clientEmail && privateKey) {
      try {
        if (admin.apps.length === 0) {
          admin.initializeApp({
            credential: admin.credential.cert({
              projectId,
              clientEmail,
              privateKey,
            }),
          });
        }
        this.firebaseInitialized = true;
        this.logger.log('Firebase Cloud Messaging initialized');
      } catch (err) {
        this.logger.warn(`FCM initialization skipped: ${(err as Error).message}`);
      }
    } else {
      this.logger.log('FCM credentials not configured; using PostgreSQL in-app notifications');
    }
  }

  isFirebaseConfigured(): boolean {
    return this.firebaseInitialized;
  }

  async registerDeviceToken(userId: string, token: string, platform: DevicePlatform) {
    return this.prisma.deviceToken.upsert({
      where: { token },
      update: {
        userId,
        platform,
        isActive: true,
        lastUsedAt: new Date(),
      },
      create: {
        userId,
        token,
        platform,
        isActive: true,
      },
    });
  }

  async unregisterDeviceToken(userId: string, token: string) {
    await this.prisma.deviceToken.updateMany({
      where: { userId, token },
      data: { isActive: false },
    });
    return { unregistered: true };
  }

  async sendToUser(params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, string>;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        data: (params.data ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });

    if (this.firebaseInitialized) {
      await this.dispatchPush([params.userId], params.title, params.body, {
        ...(params.data || {}),
        notificationId: notification.id,
        type: params.type,
      });
    }

    return notification;
  }

  async sendToUsers(params: {
    userIds: string[];
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, string>;
  }) {
    if (params.userIds.length === 0) return;

    await this.prisma.notification.createMany({
      data: params.userIds.map((userId) => ({
        userId,
        type: params.type,
        title: params.title,
        body: params.body,
        data: (params.data ?? undefined) as Prisma.InputJsonValue | undefined,
      })),
    });

    if (this.firebaseInitialized) {
      await this.dispatchPush(params.userIds, params.title, params.body, {
        ...(params.data || {}),
        type: params.type,
      });
    }
  }

  private async dispatchPush(
    userIds: string[],
    title: string,
    body: string,
    data: Record<string, string>,
  ) {
    try {
      const allTokens = await this.prisma.deviceToken.findMany({
        where: { userId: { in: userIds }, isActive: true },
        select: { id: true, token: true },
      });
      if (allTokens.length === 0) return;

      const invalidTokenIds: string[] = [];
      const chunkSize = 500;
      for (let i = 0; i < allTokens.length; i += chunkSize) {
        const chunk = allTokens.slice(i, i + chunkSize);
        const response = await admin.messaging().sendEachForMulticast({
          tokens: chunk.map((t) => t.token),
          notification: { title, body },
          data,
          android: { priority: 'high' },
          apns: { payload: { aps: { sound: 'default' } } },
        });

        response.responses.forEach((res, idx) => {
          if (!res.success && res.error) {
            const code = res.error.code;
            if (
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token'
            ) {
              invalidTokenIds.push(chunk[idx].id);
            }
          }
        });
      }

      if (invalidTokenIds.length > 0) {
        await this.prisma.deviceToken.updateMany({
          where: { id: { in: invalidTokenIds } },
          data: { isActive: false },
        });
      }
    } catch (error) {
      this.logger.warn(`FCM dispatch error: ${(error as Error).message}`);
    }
  }

  async getUserNotifications(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      unreadCount,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: existing.readAt ?? new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updatedCount: res.count };
  }
}
