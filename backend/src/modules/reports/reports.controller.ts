import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateReportDto } from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @ApiOperation({ summary: 'Submit a safety or abuse report against a user or event' })
  createReport(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateReportDto) {
    return this.reportsService.createReport(user.userId, dto);
  }

  @Get('mine')
  @ApiOperation({ summary: 'View reports submitted by the authenticated user' })
  getMyReports(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.getMyReports(user.userId);
  }
}
