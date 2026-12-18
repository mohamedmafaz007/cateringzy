import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import {
  OptionalJwtAuthGuard,
  WhatsappVerificationController,
} from './whatsapp-verification.controller';
import { WhatsappVerificationService } from './whatsapp-verification.service';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';

@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [
    AuthController,
    WhatsappVerificationController,
    WhatsappWebhookController,
  ],
  providers: [
    AuthService,
    OtpService,
    JwtStrategy,
    OptionalJwtAuthGuard,
    WhatsappVerificationService,
  ],
  exports: [AuthService, WhatsappVerificationService],
})
export class AuthModule {}
