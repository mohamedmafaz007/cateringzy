import { Controller, Delete, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user details and role profile' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user.userId);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List active login sessions for the authenticated user' })
  getSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getSessions(user.userId, user.sessionId);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke a specific login session' })
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.usersService.revokeSession(user.userId, id);
  }
}
