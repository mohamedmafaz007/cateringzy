import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateWorkerProfileDto } from './dto/worker.dto';
import { WorkerService } from './worker.service';

@ApiTags('Worker')
@ApiBearerAuth()
@Roles(UserRole.WORKER)
@Controller('worker')
export class WorkerController {
  constructor(private readonly workerService: WorkerService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated catering worker profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.workerService.getProfile(user.userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update catering worker profile and preferred categories' })
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateWorkerProfileDto) {
    return this.workerService.updateProfile(user.userId, dto);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Get worker dashboard summary, recommended jobs, and upcoming jobs' })
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.workerService.getDashboard(user.userId);
  }

  @Get('work-history')
  @ApiOperation({ summary: 'Get completed work history for authenticated worker' })
  getWorkHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.workerService.getWorkHistory(user.userId);
  }
}
