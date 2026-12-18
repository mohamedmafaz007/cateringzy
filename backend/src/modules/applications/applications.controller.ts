import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApplicationsService } from './applications.service';
import {
  ApplyEventDto,
  CancelAcceptedApplicationDto,
  EventApplicationsQueryDto,
  MyWorkQueryDto,
  RejectApplicationDto,
  WithdrawApplicationDto,
} from './dto/applications.dto';

@ApiTags('Applications')
@ApiBearerAuth()
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  // ---- WORKER ENDPOINTS ----

  @Post('events/:eventId/apply')
  @Roles(UserRole.WORKER)
  @ApiOperation({ summary: 'Apply for a published catering event' })
  applyForEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: ApplyEventDto,
  ) {
    return this.applicationsService.applyForEvent(user.userId, eventId, dto);
  }

  @Post(':id/withdraw')
  @Roles(UserRole.WORKER)
  @ApiOperation({ summary: 'Withdraw a pending application' })
  withdrawPending(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WithdrawApplicationDto,
  ) {
    return this.applicationsService.withdrawPendingApplication(user.userId, id, dto);
  }

  @Post(':id/cancel-accepted')
  @Roles(UserRole.WORKER)
  @ApiOperation({ summary: 'Cancel an accepted job following the formal cancellation process' })
  cancelAccepted(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelAcceptedApplicationDto,
  ) {
    return this.applicationsService.cancelAcceptedApplication(user.userId, id, dto);
  }

  @Get('my-work')
  @Roles(UserRole.WORKER)
  @ApiOperation({ summary: 'Get worker applications and jobs filtered by My Work tab' })
  getMyWork(@CurrentUser() user: AuthenticatedUser, @Query() query: MyWorkQueryDto) {
    return this.applicationsService.getWorkerMyWork(user.userId, query);
  }

  // ---- OWNER ENDPOINTS ----

  @Get('events/:eventId')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'List applications for an owner event with contact visibility rules' })
  getEventApplications(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Query() query: EventApplicationsQueryDto,
  ) {
    return this.applicationsService.getEventApplications(user.userId, eventId, query);
  }

  @Get('events/:eventId/workers/:workerProfileId')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'View applicant full profile for an owner event' })
  getApplicantProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('workerProfileId', new ParseUUIDPipe()) workerProfileId: string,
  ) {
    return this.applicationsService.getApplicantProfileForEvent(
      user.userId,
      eventId,
      workerProfileId,
    );
  }

  @Post(':id/accept')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Atomically accept a worker application and decrement vacancies' })
  acceptApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.applicationsService.acceptApplication(user.userId, id);
  }

  @Post(':id/reject')
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Reject a pending worker application' })
  rejectApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectApplicationDto,
  ) {
    return this.applicationsService.rejectApplication(user.userId, id, dto);
  }
}
