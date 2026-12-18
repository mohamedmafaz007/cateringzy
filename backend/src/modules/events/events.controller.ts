import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public, Roles } from '../../common/decorators/roles.decorator';
import {
  CancelEventDto,
  CreateCustomWorkerCategoryDto,
  CreateEventDto,
  DiscoverEventsQueryDto,
  OwnerEventsQueryDto,
  UpdateEventDto,
} from './dto/events.dto';
import { EventsService } from './events.service';

@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'Get active event categories and worker categories' })
  getCategories() {
    return this.eventsService.getCategories();
  }

  @Post('worker-categories')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create or find a custom work category' })
  createWorkerCategory(@Body() dto: CreateCustomWorkerCategoryDto) {
    return this.eventsService.createCustomWorkerCategory(dto);
  }

  // ---- OWNER ENDPOINTS ----

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Create a new event (save as draft or publish immediately)' })
  createEvent(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateEventDto) {
    return this.eventsService.createEvent(user.userId, dto);
  }

  @Get('owner/my-events')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'List owner events filtered by tab or status' })
  getOwnerEvents(@CurrentUser() user: AuthenticatedUser, @Query() query: OwnerEventsQueryDto) {
    return this.eventsService.getOwnerEvents(user.userId, query);
  }

  @Get('owner/:id')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Get detailed view of an owner event with application counts' })
  getOwnerEventById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventsService.getOwnerEventById(user.userId, id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Edit event details with confirmed-worker safeguards' })
  updateEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.updateEvent(user.userId, id, dto);
  }

  @Post(':id/publish')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Publish a draft or paused event' })
  publishEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventsService.publishEvent(user.userId, id);
  }

  @Post(':id/pause')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Pause or resume applications on a published event' })
  togglePause(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventsService.togglePauseApplications(user.userId, id);
  }

  @Post(':id/ongoing')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Mark a published event as ongoing' })
  markOngoing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventsService.markOngoing(user.userId, id);
  }

  @Post(':id/cancel')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Cancel an event with a mandatory reason and notify workers' })
  cancelEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelEventDto,
  ) {
    return this.eventsService.cancelEvent(user.userId, id, dto);
  }

  @Post(':id/duplicate')
  @ApiBearerAuth()
  @Roles(UserRole.OWNER)
  @ApiOperation({ summary: 'Duplicate an existing event into a new draft' })
  duplicateEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.eventsService.duplicateEvent(user.userId, id);
  }

  // ---- WORKER ENDPOINTS ----

  @Get('discover')
  @ApiBearerAuth()
  @Roles(UserRole.WORKER)
  @ApiOperation({
    summary: 'Discover published catering jobs with search, filters, and distance sorting',
  })
  discoverEvents(@CurrentUser() user: AuthenticatedUser, @Query() query: DiscoverEventsQueryDto) {
    return this.eventsService.discoverEvents(user.userId, query);
  }

  @Get(':id')
  @ApiBearerAuth()
  @Roles(UserRole.WORKER)
  @ApiOperation({
    summary: 'View full event details as a worker (contact protected until accepted)',
  })
  getWorkerEventDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
  ) {
    const parsedLat = lat ? parseFloat(lat) : undefined;
    const parsedLng = lng ? parseFloat(lng) : undefined;
    return this.eventsService.getWorkerEventDetails(
      user.userId,
      id,
      Number.isFinite(parsedLat) ? parsedLat : undefined,
      Number.isFinite(parsedLng) ? parsedLng : undefined,
    );
  }
}
