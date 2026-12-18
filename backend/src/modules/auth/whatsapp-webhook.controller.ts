import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/roles.decorator';
import { WhatsappVerificationService } from './whatsapp-verification.service';

@ApiExcludeController()
@Controller('webhook/whatsapp')
export class WhatsappWebhookController {
  constructor(private readonly whatsappService: WhatsappVerificationService) {}

  @Public()
  @SkipThrottle()
  @Get()
  handshake(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ) {
    const confirmedChallenge = this.whatsappService.verifyWebhookHandshake(
      mode,
      verifyToken,
      challenge,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(HttpStatus.OK).type('text/plain').send(confirmedChallenge);
  }

  @Public()
  @Throttle({ default: { limit: 600, ttl: 60000 } })
  @Post()
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
  ) {
    const rawBuffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.alloc(0);

    return this.whatsappService.handleWebhookPayload(rawBuffer, signatureHeader);
  }
}

