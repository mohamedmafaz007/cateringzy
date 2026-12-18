import { Controller, Get, HttpStatus, Module, Res, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { Public } from '../../common/decorators/roles.decorator';
import { RedisService } from '../../common/services/redis.service';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check for database and Redis connectivity' })
  async check() {
    let dbStatus = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    const redisStatus = await this.redis.ping();

    if (dbStatus !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'degraded',
        database: dbStatus,
        redis: redisStatus,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'ok',
      database: dbStatus,
      redis: redisStatus,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}

@ApiExcludeController()
@Controller('privacy-policy')
export class PrivacyController {
  @Public()
  @SkipThrottle()
  @Get()
  getPrivacyPolicy(@Res() res: Response) {
    res.status(HttpStatus.OK).type('text/html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Cateringzy Privacy Policy</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #1b241f; }
    h1, h2 { color: #0b5d34; }
    code { background: #f3f6f4; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Cateringzy Privacy Policy</h1>
  <p><strong>Last Updated:</strong> December 18, 2026</p>
  <p>Cateringzy connects catering service owners and catering workforce staff. This Privacy Policy describes what information we collect, how it is used for account verification and event staffing, and how you can delete your account.</p>

  <h2>1. Information We Collect</h2>
  <ul>
    <li><strong>Account & Profile Information:</strong> Name, phone number (E.164 format), optional email, business or work profile details, and optional profile photo.</li>
    <li><strong>Phone Verification Data:</strong> When you verify your phone number via WhatsApp inbound challenge or SMS OTP fallback, we temporarily process your normalized phone number, cryptographic challenge/session hashes, and Meta webhook message IDs for replay protection.</li>
    <li><strong>Event & Location Information:</strong> Event venues, shifts, applications, attendance status, and optional GPS location used for nearby shift discovery.</li>
  </ul>

  <h2>2. How We Use Information</h2>
  <ul>
    <li>To verify phone ownership, prevent duplicate accounts, and protect accounts with session authentication.</li>
    <li>To match catering owners with event workers and deliver event updates and push notifications.</li>
  </ul>

  <h2>3. Data Minimization & Retention</h2>
  <p>Verification challenges expire after 10 minutes. Expired or consumed verification challenge hashes and webhook deduplication records are automatically purged after 24 hours. We do not sell personal data or store unhashed verification tokens.</p>

  <h2>4. Account & Data Deletion</h2>
  <p>You may deactivate and soft-delete your Cateringzy account at any time directly inside the app under <strong>Profile &rarr; Deactivate Account</strong>, which revokes all active sessions and device tokens immediately.</p>

  <h2>5. Contact</h2>
  <p>For privacy inquiries or data deletion requests, contact the Cateringzy team through the app support channel.</p>
</body>
</html>`);
  }
}

@Module({
  controllers: [HealthController, PrivacyController],
})
export class HealthModule {}
