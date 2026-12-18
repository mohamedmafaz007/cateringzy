import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  NotificationQueryDto,
  RegisterDeviceTokenDto,
  UnregisterDeviceTokenDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';
import { ReminderService } from './reminder.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly reminderService: ReminderService,
  ) {}

  @Post('device-token')
  @ApiOperation({ summary: 'Register or refresh an FCM device token' })
  registerDeviceToken(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterDeviceTokenDto) {
    return this.notificationsService.registerDeviceToken(user.userId, dto.token, dto.platform);
  }

  @Post('device-token/unregister')
  @ApiOperation({ summary: 'Deactivate an FCM device token on logout' })
  unregisterDeviceToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UnregisterDeviceTokenDto,
  ) {
    return this.notificationsService.unregisterDeviceToken(user.userId, dto.token);
  }

  @Get()
  @ApiOperation({ summary: 'Get paginated notification history and unread count' })
  getMyNotifications(@CurrentUser() user: AuthenticatedUser, @Query() query: NotificationQueryDto) {
    return this.notificationsService.getUserNotifications(user.userId, query.page, query.limit);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markAsRead(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.notificationsService.markAsRead(user.userId, id);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all user notifications as read' })
  markAllAsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(user.userId);
  }

  @Post('reminders/dispatch')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Manually trigger 1-hour-before event reminder sweep (Admin)' })
  triggerReminders() {
    return this.reminderService.processUpcomingEventReminders();
  }
}
