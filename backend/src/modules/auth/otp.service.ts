import { BadRequestException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async sendOtp(mobileNumber: string, purpose: OtpPurpose) {
    // Rate-limit recent OTP requests per mobile+purpose (60s cooldown)
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    const recent = await this.prisma.otpVerification.findFirst({
      where: {
        mobileNumber,
        purpose,
        createdAt: { gte: oneMinuteAgo },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (recent) {
      throw new HttpException(
        'Please wait 60 seconds before requesting another OTP',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(code, 10);
    const expiresMinutes = this.configService.get<number>('app.otp.expiresMinutes') || 10;
    const maxAttempts = this.configService.get<number>('app.otp.maxAttempts') || 5;

    const record = await this.prisma.otpVerification.create({
      data: {
        mobileNumber,
        purpose,
        otpHash,
        maxAttempts,
        expiresAt: new Date(Date.now() + expiresMinutes * 60 * 1000),
      },
    });

    await this.dispatchSms(mobileNumber, code, purpose);

    const isNonProd = this.configService.get<string>('app.nodeEnv') !== 'production';
    const provider = this.configService.get<string>('app.otp.provider') || 'console';

    return {
      otpId: record.id,
      expiresInMinutes: expiresMinutes,
      provider,
      ...(isNonProd && provider === 'console' ? { devOtpPreview: code } : {}),
    };
  }

  async verifyOtp(
    mobileNumber: string,
    purpose: OtpPurpose,
    otp: string,
    consume = true,
  ): Promise<boolean> {
    const record = await this.prisma.otpVerification.findFirst({
      where: {
        mobileNumber,
        purpose,
        verifiedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new BadRequestException(
        'No active OTP found for this mobile number. Please request a new OTP.',
      );
    }

    if (record.expiresAt < new Date()) {
      throw new BadRequestException('OTP has expired. Please request a new one.');
    }

    if (record.attempts >= record.maxAttempts) {
      throw new BadRequestException(
        'Maximum OTP verification attempts exceeded. Please request a new OTP.',
      );
    }

    const isMatch = await bcrypt.compare(otp, record.otpHash);
    if (!isMatch) {
      await this.prisma.otpVerification.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid OTP code');
    }

    if (consume) {
      await this.prisma.otpVerification.update({
        where: { id: record.id },
        data: { verifiedAt: new Date() },
      });
    }

    return true;
  }

  private async dispatchSms(mobileNumber: string, code: string, purpose: OtpPurpose) {
    const provider = this.configService.get<string>('app.otp.provider') || 'console';
    const message = `Your Cateringzy verification code for ${purpose.toLowerCase()} is ${code}. Valid for 10 minutes.`;

    if (provider === 'twilio') {
      const sid = this.configService.get<string>('app.otp.twilioAccountSid');
      const token = this.configService.get<string>('app.otp.twilioAuthToken');
      const from = this.configService.get<string>('app.otp.twilioFromNumber');
      if (!sid || !token || !from) {
        this.logger.warn(
          'Twilio selected but credentials are incomplete; logging OTP in console mode',
        );
        this.logger.log(`[OTP-DEV] ${mobileNumber} (${purpose}): ${code}`);
        return;
      }
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const body = new URLSearchParams({ To: mobileNumber, From: from, Body: message });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.error(`Twilio SMS failed: ${text}`);
        throw new BadRequestException('Failed to send OTP SMS');
      }
      return;
    }

    if (provider === 'msg91') {
      const authKey = this.configService.get<string>('app.otp.msg91AuthKey');
      const templateId = this.configService.get<string>('app.otp.msg91TemplateId');
      if (!authKey || !templateId) {
        this.logger.warn(
          'MSG91 selected but credentials are incomplete; logging OTP in console mode',
        );
        this.logger.log(`[OTP-DEV] ${mobileNumber} (${purpose}): ${code}`);
        return;
      }
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: {
          authkey: authKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: templateId,
          mobile: mobileNumber.replace('+', ''),
          otp: code,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.error(`MSG91 SMS failed: ${text}`);
        throw new BadRequestException('Failed to send OTP SMS');
      }
      return;
    }

    // Console provider (safe development default)
    this.logger.log(
      `[OTP-${provider.toUpperCase()}] Mobile=${mobileNumber} Purpose=${purpose} Code=${code}`,
    );
  }
}
