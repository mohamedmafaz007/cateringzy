import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AttendanceService } from './attendance.service';
import { BulkMarkAttendanceDto, CompleteEventDto, MarkAttendanceDto } from './dto/attendance.dto';

@ApiTags('Attendance')
@ApiBearerAuth()
@Roles(UserRole.OWNER)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('events/:eventId')
  @ApiOperation({ summary: 'Get confirmed workers and their attendance status for an event' })
  getEventAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
  ) {
    return this.attendanceService.getEventAttendance(user.userId, eventId);
  }

  @Patch('events/:eventId/workers/:workerProfileId')
  @ApiOperation({ summary: 'Mark an accepted worker as PRESENT or ABSENT' })
  markWorkerAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Param('workerProfileId', new ParseUUIDPipe()) workerProfileId: string,
    @Body() dto: MarkAttendanceDto,
  ) {
    return this.attendanceService.markWorkerAttendance(user.userId, eventId, workerProfileId, dto);
  }

  @Post('events/:eventId/bulk')
  @ApiOperation({ summary: 'Bulk mark attendance for multiple confirmed workers' })
  bulkMarkAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: BulkMarkAttendanceDto,
  ) {
    return this.attendanceService.bulkMarkAttendance(user.userId, eventId, dto);
  }

  @Post('events/:eventId/complete')
  @ApiOperation({
    summary: 'Complete an event with incomplete-attendance safeguard',
  })
  completeEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: CompleteEventDto,
  ) {
    return this.attendanceService.completeEvent(user.userId, eventId, dto);
  }
}
