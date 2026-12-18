import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateOwnerProfileDto } from './dto/owner.dto';
import { OwnerService } from './owner.service';

@ApiTags('Owner')
@ApiBearerAuth()
@Roles(UserRole.OWNER)
@Controller('owner')
export class OwnerController {
  constructor(private readonly ownerService: OwnerService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated catering owner profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.ownerService.getProfile(user.userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update catering owner profile' })
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOwnerProfileDto) {
    return this.ownerService.updateProfile(user.userId, dto);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Get catering owner dashboard metrics and upcoming events' })
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.ownerService.getDashboard(user.userId);
  }
}
