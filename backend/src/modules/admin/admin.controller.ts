import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminService } from './admin.service';
import {
  AdminApplicationsQueryDto,
  AdminAttendanceQueryDto,
  AdminAuditLogsQueryDto,
  AdminDeviceTokensQueryDto,
  AdminEventsQueryDto,
  AdminNotificationsQueryDto,
  AdminOtpQueryDto,
  AdminOwnersQueryDto,
  AdminReasonDto,
  AdminReportsQueryDto,
  AdminSessionsQueryDto,
  AdminUpdateOwnerDto,
  AdminUpdateWorkerDto,
  AdminWebhookEventsQueryDto,
  AdminWhatsappChallengesQueryDto,
  AdminWorkersQueryDto,
  AnalyticsQueryDto,
  BroadcastNotificationDto,
  CreateCategoryDto,
  ManualVerifyMobileDto,
  ResolveReportDto,
  ToggleCategoryDto,
  UpdateCategoryDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

function setNoStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // ---- Stats & Analytics ----

  @Get('stats')
  @ApiOperation({ summary: 'Get platform-wide statistics' })
  getStats(@Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getPlatformStats();
  }

  @Get('analytics/overview')
  @ApiOperation({ summary: 'Get executive analytics, time series, and breakdowns' })
  getAnalyticsOverview(
    @Query() query: AnalyticsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getAnalyticsOverview(query);
  }

  // ---- Owners ----

  @Get('owners')
  @ApiOperation({ summary: 'List registered catering owners with filters' })
  getOwners(@Query() query: AdminOwnersQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getOwners(query);
  }

  @Get('owners/:id')
  @ApiOperation({ summary: 'Get full details of a catering owner account' })
  getOwnerById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getOwnerById(id);
  }

  @Patch('owners/:id')
  @ApiOperation({ summary: 'Update owner business details (audited)' })
  updateOwner(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminUpdateOwnerDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateOwner(admin.userId, id, dto, ip);
  }

  // ---- Workers ----

  @Get('workers')
  @ApiOperation({ summary: 'List registered catering workers with filters' })
  getWorkers(@Query() query: AdminWorkersQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getWorkers(query);
  }

  @Get('workers/:id')
  @ApiOperation({ summary: 'Get full details of a catering worker account' })
  getWorkerById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getWorkerById(id);
  }

  @Patch('workers/:id')
  @ApiOperation({ summary: 'Update worker profile details (audited)' })
  updateWorker(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminUpdateWorkerDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateWorker(admin.userId, id, dto, ip);
  }

  // ---- User Lifecycle & Security ----

  @Post('users/:id/reveal-contact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reveal full user phone/email contact (audited PII access)' })
  revealContact(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.revealUserContact(admin.userId, id, ip);
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: 'Suspend or activate an owner/worker account' })
  updateUserStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateUserStatus(admin.userId, id, dto, ip);
  }

  @Post('users/:id/unlock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unlock a brute-force-locked account' })
  unlockUser(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ip: string,
  ) {
    return this.adminService.unlockUser(admin.userId, id, ip);
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Force-logout a user from all active sessions' })
  revokeUserSessions(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ip: string,
  ) {
    return this.adminService.revokeUserSessions(admin.userId, id, ip);
  }

  @Post('users/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-deactivate an account with mandatory reason' })
  deactivateUser(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminReasonDto,
    @Ip() ip: string,
  ) {
    return this.adminService.deactivateUser(admin.userId, id, dto, ip);
  }

  @Patch('users/:id/verify-mobile')
  @ApiOperation({ summary: 'Manually override mobile verification flag (audited)' })
  overrideMobileVerification(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ManualVerifyMobileDto,
    @Ip() ip: string,
  ) {
    return this.adminService.overrideMobileVerification(admin.userId, id, dto, ip);
  }

  // ---- Events Oversight ----

  @Get('events')
  @ApiOperation({ summary: 'Monitor all platform events with filters' })
  getEvents(@Query() query: AdminEventsQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getEvents(query);
  }

  @Get('events/:id')
  @ApiOperation({ summary: 'Deep event inspector with roles, applications, history, and reports' })
  getEventById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getEventById(id);
  }

  @Post('events/:id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause applications for an event with mandatory reason' })
  pauseEvent(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminReasonDto,
    @Ip() ip: string,
  ) {
    return this.adminService.pauseEvent(admin.userId, id, dto, ip);
  }

  @Post('events/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Force-cancel an event and notify owner & workers' })
  cancelEvent(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminReasonDto,
    @Ip() ip: string,
  ) {
    return this.adminService.cancelEvent(admin.userId, id, dto, ip);
  }

  @Post('events/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore a paused or soft-deleted event' })
  restoreEvent(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ip: string,
  ) {
    return this.adminService.restoreEvent(admin.userId, id, ip);
  }

  @Delete('events/:id')
  @ApiOperation({ summary: 'Soft-delete an event with mandatory reason' })
  softDeleteEvent(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminReasonDto,
    @Ip() ip: string,
  ) {
    return this.adminService.softDeleteEvent(admin.userId, id, dto, ip);
  }

  // ---- Applications & Attendance ----

  @Get('applications')
  @ApiOperation({ summary: 'Monitor applications across the platform' })
  getApplications(
    @Query() query: AdminApplicationsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getApplications(query);
  }

  @Get('applications/:id')
  @ApiOperation({ summary: 'Get full application detail and status history' })
  getApplicationById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getApplicationById(id);
  }

  @Get('attendance')
  @ApiOperation({ summary: 'Monitor platform attendance and overdue unmarked shifts' })
  getAttendance(
    @Query() query: AdminAttendanceQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getAttendance(query);
  }

  // ---- Master Categories CRUD ----

  @Get('event-categories')
  @ApiOperation({ summary: 'List all event categories with usage counts' })
  getEventCategories() {
    return this.adminService.getEventCategories();
  }

  @Post('event-categories')
  @ApiOperation({ summary: 'Create a new event category' })
  createEventCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.createEventCategory(admin.userId, dto, ip);
  }

  @Patch('event-categories/:id')
  @ApiOperation({ summary: 'Update an event category' })
  updateEventCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateEventCategory(admin.userId, id, dto, ip);
  }

  @Patch('event-categories/:id/toggle')
  @ApiOperation({ summary: 'Enable or deactivate an event category' })
  toggleEventCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ToggleCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateEventCategory(
      admin.userId,
      id,
      { isActive: dto.isActive },
      ip,
    );
  }

  @Get('worker-categories')
  @ApiOperation({ summary: 'List all worker categories with usage counts' })
  getWorkerCategories() {
    return this.adminService.getWorkerCategories();
  }

  @Post('worker-categories')
  @ApiOperation({ summary: 'Create a new worker category' })
  createWorkerCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.createWorkerCategory(admin.userId, dto, ip);
  }

  @Patch('worker-categories/:id')
  @ApiOperation({ summary: 'Update a worker category' })
  updateWorkerCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateWorkerCategory(admin.userId, id, dto, ip);
  }

  @Patch('worker-categories/:id/toggle')
  @ApiOperation({ summary: 'Enable or deactivate a worker category' })
  toggleWorkerCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ToggleCategoryDto,
    @Ip() ip: string,
  ) {
    return this.adminService.updateWorkerCategory(
      admin.userId,
      id,
      { isActive: dto.isActive },
      ip,
    );
  }

  // ---- Reports ----

  @Get('reports')
  @ApiOperation({ summary: 'Review reported users and events' })
  getReports(@Query() query: AdminReportsQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getReports(query);
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Get report detail and target history count' })
  getReportById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getReportById(id);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'Resolve report with optional atomic suspend/cancel action' })
  resolveReport(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResolveReportDto,
    @Ip() ip: string,
  ) {
    return this.adminService.resolveReport(admin.userId, id, dto, ip);
  }

  // ---- Verifications, OTP & WhatsApp Ops (Redacted) ----

  @Get('verifications/whatsapp/metrics')
  @ApiOperation({ summary: 'Get live WhatsApp verification metrics' })
  getWhatsappMetrics(@Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getWhatsappMetrics();
  }

  @Get('verifications/whatsapp')
  @ApiOperation({ summary: 'List redacted WhatsApp verification challenges' })
  getWhatsappChallenges(
    @Query() query: AdminWhatsappChallengesQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getWhatsappChallenges(query);
  }

  @Get('verifications/webhooks')
  @ApiOperation({ summary: 'List WhatsApp webhook deduplication/outcome events' })
  getWhatsappWebhookEvents(
    @Query() query: AdminWebhookEventsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getWhatsappWebhookEvents(query);
  }

  @Get('verifications/otp')
  @ApiOperation({ summary: 'List redacted SMS OTP attempt metadata (never hashes)' })
  getOtpMetadata(@Query() query: AdminOtpQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getOtpMetadata(query);
  }

  @Post('verifications/cleanup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run expired WhatsApp verification cleanup on demand' })
  triggerWhatsappCleanup(@CurrentUser() admin: AuthenticatedUser, @Ip() ip: string) {
    return this.adminService.triggerWhatsappCleanup(admin.userId, ip);
  }

  // ---- Notifications & Device Tokens ----

  @Get('notifications')
  @ApiOperation({ summary: 'List platform notification history' })
  getNotifications(
    @Query() query: AdminNotificationsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getNotifications(query);
  }

  @Post('notifications/broadcast')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send or preview a targeted broadcast notification' })
  broadcastNotification(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: BroadcastNotificationDto,
    @Ip() ip: string,
  ) {
    return this.adminService.broadcastNotification(admin.userId, dto, ip);
  }

  @Get('device-tokens')
  @ApiOperation({ summary: 'List masked FCM device tokens and platform summary' })
  getDeviceTokens(
    @Query() query: AdminDeviceTokensQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    setNoStore(res);
    return this.adminService.getDeviceTokens(query);
  }

  @Post('device-tokens/prune')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete inactive FCM device tokens' })
  pruneDeviceTokens(@CurrentUser() admin: AuthenticatedUser, @Ip() ip: string) {
    return this.adminService.pruneInactiveDeviceTokens(admin.userId, ip);
  }

  // ---- Sessions, Security, Audit Logs & Health ----

  @Get('sessions')
  @ApiOperation({ summary: 'List active or historical user sessions' })
  getSessions(@Query() query: AdminSessionsQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getSessions(query);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Force-revoke a single session' })
  revokeSession(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ip: string,
  ) {
    return this.adminService.revokeSession(admin.userId, id, ip);
  }

  @Get('security/locked-accounts')
  @ApiOperation({ summary: 'List temporarily locked accounts' })
  getLockedAccounts(@Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getLockedAccounts();
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Explore immutable administrative and security audit logs' })
  getAuditLogs(@Query() query: AdminAuditLogsQueryDto, @Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getAuditLogs(query);
  }

  @Get('system/health')
  @ApiOperation({ summary: 'Get detailed runtime health and capability flags (no secrets)' })
  getSystemHealth(@Res({ passthrough: true }) res: Response) {
    setNoStore(res);
    return this.adminService.getSystemHealth();
  }

  // ---- Safe CSV Exports ----

  @Get('exports/:entity')
  @ApiOperation({ summary: 'Export formula-sanitized CSV (audited)' })
  async exportCsv(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('entity') entity: string,
    @Ip() ip: string,
    @Res() res: Response,
  ) {
    const result = await this.adminService.exportEntityCsv(admin.userId, entity, ip);
    setNoStore(res);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.status(HttpStatus.OK).send(result.csv);
  }
}
