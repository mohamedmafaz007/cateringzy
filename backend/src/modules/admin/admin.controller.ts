import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminService } from './admin.service';
import {
  AdminEventsQueryDto,
  AdminPaginationDto,
  ResolveReportDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Get platform-wide statistics' })
  getStats() {
    return this.adminService.getPlatformStats();
  }

  @Get('owners')
  @ApiOperation({ summary: 'List registered catering owners' })
  getOwners(@Query() query: AdminPaginationDto) {
    return this.adminService.getOwners(query);
  }

  @Get('workers')
  @ApiOperation({ summary: 'List registered catering workers' })
  getWorkers(@Query() query: AdminPaginationDto) {
    return this.adminService.getWorkers(query);
  }

  @Get('events')
  @ApiOperation({ summary: 'Monitor all platform events (filterable by status, e.g. CANCELLED)' })
  getEvents(@Query() query: AdminEventsQueryDto) {
    return this.adminService.getEvents(query);
  }

  @Get('applications')
  @ApiOperation({ summary: 'Monitor applications across the platform' })
  getApplications(@Query() query: AdminPaginationDto) {
    return this.adminService.getApplications(query);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Review reported users and events' })
  getReports(@Query() query: AdminPaginationDto) {
    return this.adminService.getReports(query);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'Update report review status and admin notes' })
  resolveReport(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResolveReportDto,
  ) {
    return this.adminService.resolveReport(admin.userId, id, dto);
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: 'Suspend or activate an owner/worker account' })
  updateUserStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.adminService.updateUserStatus(admin.userId, id, dto);
  }
}
