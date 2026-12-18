import {
  Body,
  Controller,
  ExecutionContext,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Injectable,
  Ip,
  MessageEvent,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { Observable, from, interval, of } from 'rxjs';
import { catchError, startWith, switchMap, takeWhile } from 'rxjs/operators';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public, Roles } from '../../common/decorators/roles.decorator';
import {
  CompleteWhatsappVerificationDto,
  StartWhatsappVerificationDto,
} from './dto/whatsapp-verification.dto';
import { WhatsappVerificationService } from './whatsapp-verification.service';

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }

  handleRequest<TUser = AuthenticatedUser | null>(_err: unknown, user: TUser): TUser {
    return (user || null) as TUser;
  }
}

@ApiTags('Authentication - WhatsApp Verification')
@Controller('auth/whatsapp')
export class WhatsappVerificationController {
  constructor(private readonly whatsappService: WhatsappVerificationService) {}

  @Public()
  @Get('config')
  @ApiOperation({ summary: 'Check whether inbound WhatsApp verification is enabled' })
  getConfig() {
    return this.whatsappService.getClientCapabilities();
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Create a single-use 128-bit inbound WhatsApp verification challenge',
  })
  async start(
    @Body() dto: StartWhatsappVerificationDto,
    @Ip() ip: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return this.whatsappService.startChallenge(
      dto,
      ip,
      user ? { userId: user.userId, sessionId: user.sessionId } : null,
    );
  }

  @Public()
  @SkipThrottle()
  @Get('status/:id')
  @ApiOperation({
    summary: 'Poll verification challenge status using the separate Bearer status token',
  })
  async status(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('authorization') authorization: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return this.whatsappService.getChallengeStatus(id, authorization, ip);
  }

  @Public()
  @SkipThrottle()
  @Sse('stream/:id')
  @ApiOperation({
    summary: 'Optional SSE status stream authenticated via Bearer status token',
  })
  async stream(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('authorization') authorization: string | undefined,
    @Ip() ip: string,
  ): Promise<Observable<MessageEvent>> {
    // Authenticate upfront so unauthorized connections fail immediately with 404
    const initial = await this.whatsappService.getChallengeStatus(id, authorization, ip);
    if (initial.status !== 'pending') {
      return of({ data: initial });
    }

    return interval(3000).pipe(
      startWith(-1),
      switchMap((tick) => {
        if (tick === -1) return of(initial);
        return from(this.whatsappService.getChallengeStatus(id, authorization, ip));
      }),
      takeWhile((state) => state.status === 'pending', true),
      switchMap((state) => of({ data: state } as MessageEvent)),
      catchError((err) => {
        if (err instanceof NotFoundException) {
          throw err;
        }
        return of({ data: { status: 'error' } } as MessageEvent);
      }),
    );
  }

  @Post('complete')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consume verified WhatsApp challenge for the currently signed-in account',
  })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CompleteWhatsappVerificationDto,
    @Ip() ip: string,
  ) {
    return this.whatsappService.completeAuthenticatedUserVerification(
      user.userId,
      dto.challengeId,
      dto.sessionToken,
      ip,
    );
  }

  @Roles(UserRole.ADMIN)
  @Get('metrics')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Operational monitoring metrics for WhatsApp verification' })
  metrics() {
    return this.whatsappService.getMetrics();
  }
}

