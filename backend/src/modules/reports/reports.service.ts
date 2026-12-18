import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ReportTargetType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateReportDto } from './dto/reports.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async createReport(reporterUserId: string, dto: CreateReportDto) {
    if (dto.targetType === ReportTargetType.USER) {
      if (!dto.targetUserId) {
        throw new BadRequestException('targetUserId is required when reporting a user');
      }
      if (dto.targetUserId === reporterUserId) {
        throw new BadRequestException('You cannot report your own account');
      }
      const user = await this.prisma.user.findUnique({ where: { id: dto.targetUserId } });
      if (!user) {
        throw new NotFoundException('Reported user not found');
      }
    } else if (dto.targetType === ReportTargetType.EVENT) {
      if (!dto.targetEventId) {
        throw new BadRequestException('targetEventId is required when reporting an event');
      }
      const event = await this.prisma.event.findUnique({ where: { id: dto.targetEventId } });
      if (!event) {
        throw new NotFoundException('Reported event not found');
      }
    }

    return this.prisma.report.create({
      data: {
        reporterUserId,
        targetType: dto.targetType,
        targetUserId: dto.targetUserId ?? null,
        targetEventId: dto.targetEventId ?? null,
        reason: dto.reason.trim(),
        details: dto.details?.trim() || null,
      },
    });
  }

  async getMyReports(reporterUserId: string) {
    return this.prisma.report.findMany({
      where: { reporterUserId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
