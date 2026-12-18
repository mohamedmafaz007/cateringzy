import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose, Prisma, WhatsappVerificationStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { CountryCode } from 'libphonenumber-js';
import { AuditService } from '../../common/services/audit.service';
import { RedisService } from '../../common/services/redis.service';
import { metaSenderToDigits, parseE164Phone, redactPhone } from '../../common/utils/phone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { StartWhatsappVerificationDto } from './dto/whatsapp-verification.dto';

const VERIFY_COMMAND_REGEX = /^VERIFY ([a-f0-9]{32})$/i;
const MAX_WEBHOOK_BYTES = 1024 * 1024; // 1 MB hard limit

export type WhatsappChallengeHint =
  | 'sender_hidden'
  | 'sender_mismatch'
  | 'wrong_code'
  | null;

export interface WhatsappWebhookMetaPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        messages?: Array<{
          id?: string;
          from?: string;
          user_id?: string;
          type?: string;
          timestamp?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

@Injectable()
export class WhatsappVerificationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappVerificationService.name);
  private cleanupTimer: NodeJS.Timeout | null = null;

  private readonly metrics = {
    challengesStarted: 0,
    challengesVerified: 0,
    challengesConsumed: 0,
    webhookRequests: 0,
    webhookSignatureFailures: 0,
    webhookDuplicatesSkipped: 0,
    webhookSenderHidden: 0,
    webhookSenderMismatch: 0,
    webhookWrongRecipient: 0,
    rateLimitRejections: 0,
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly auditService: AuditService,
  ) {}

  onModuleInit() {
    if (this.configService.get<string>('app.nodeEnv') === 'test') {
      return;
    }
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpiredRecords().catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`WhatsApp verification cleanup error: ${msg}`);
      });
    }, 15 * 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  isEnabled(): boolean {
    const enabled = this.configService.get<boolean>('app.whatsapp.enabled') === true;
    const businessNumber = this.configService.get<string>('app.whatsapp.businessNumber') || '';
    const phoneNumberId = this.configService.get<string>('app.whatsapp.phoneNumberId') || '';
    const appSecret = this.configService.get<string>('app.whatsapp.appSecret') || '';
    const verifyToken = this.configService.get<string>('app.whatsapp.verifyToken') || '';
    return Boolean(enabled && businessNumber && phoneNumberId && appSecret && verifyToken);
  }

  getClientCapabilities() {
    return {
      enabled: this.isEnabled(),
      smsFallbackAvailable: true,
      pollIntervalSeconds: 3,
      challengeTtlSeconds: this.getChallengeTtlSeconds(),
    };
  }

  getMetrics() {
    return { ...this.metrics };
  }

  async startChallenge(
    dto: StartWhatsappVerificationDto,
    clientIp: string,
    authenticatedUser?: { userId: string; sessionId: string } | null,
  ) {
    if (!this.isEnabled()) {
      throw new ServiceUnavailableException(
        'WhatsApp verification is not enabled on this server. Please use SMS OTP fallback.',
      );
    }

    if (dto.consentAccepted === false) {
      throw new BadRequestException(
        'Consent is required to perform WhatsApp inbound number verification.',
      );
    }

    const country = dto.countryCode?.toUpperCase() as CountryCode | undefined;
    const parsed = parseE164Phone(dto.mobileNumber, country);
    if (!parsed) {
      throw new BadRequestException(
        'Please enter a valid international phone number with country code.',
      );
    }

    if (dto.purpose === OtpPurpose.REGISTER) {
      const existing = await this.prisma.user.findUnique({
        where: { mobileNumber: parsed.e164 },
      });
      if (existing && !existing.deletedAt) {
        throw new ConflictException('An account with this mobile number already exists');
      }
    } else if (dto.purpose === OtpPurpose.PASSWORD_RESET) {
      const existing = await this.prisma.user.findUnique({
        where: { mobileNumber: parsed.e164 },
      });
      if (!existing || existing.deletedAt) {
        throw new BadRequestException('No active account found with this mobile number');
      }
    }

    const pendingSessionId =
      authenticatedUser?.sessionId ||
      (dto.pendingSessionId?.trim() || crypto.randomBytes(16).toString('hex'));
    const accountScopeKey = authenticatedUser?.userId || pendingSessionId;
    const safeIp = (clientIp || 'unknown').slice(0, 64);

    await this.enforceStartRateLimits({
      accountKey: accountScopeKey,
      phoneE164: parsed.e164,
      ip: safeIp,
    });

    const businessNumber = this.configService.get<string>('app.whatsapp.businessNumber') || '';
    const ttlSeconds = this.getChallengeTtlSeconds();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    // 128-bit single-use verification token + separate 256-bit status & session binding tokens
    const rawCode = crypto.randomBytes(16).toString('hex');
    const rawStatusToken = crypto.randomBytes(32).toString('base64url');
    const rawSessionToken = crypto.randomBytes(32).toString('base64url');

    const challenge = await this.prisma.whatsappVerificationChallenge.create({
      data: {
        pendingSessionId,
        sessionTokenHash: this.sha256(rawSessionToken),
        userId: authenticatedUser?.userId ?? null,
        purpose: dto.purpose,
        phoneE164: parsed.e164,
        phoneDigits: parsed.digits,
        codeHash: this.sha256(rawCode),
        statusTokenHash: this.sha256(rawStatusToken),
        clientIp: safeIp,
        status: WhatsappVerificationStatus.PENDING,
        expiresAt,
      },
    });

    this.metrics.challengesStarted++;

    await this.auditService.log({
      actorUserId: authenticatedUser?.userId,
      action: 'WHATSAPP_CHALLENGE_STARTED',
      entityType: 'WHATSAPP_VERIFICATION',
      entityId: challenge.id,
      metadata: {
        purpose: dto.purpose,
        phoneMasked: redactPhone(parsed.e164),
      },
      ipAddress: safeIp,
    });

    this.logger.log(
      `Started WhatsApp challenge id=${challenge.id} purpose=${dto.purpose} phone=${redactPhone(parsed.e164)}`,
    );

    const command = `VERIFY ${rawCode}`;
    const url = `https://wa.me/${businessNumber}?text=${encodeURIComponent(command)}`;

    return {
      id: challenge.id,
      statusToken: rawStatusToken,
      pendingSessionId,
      sessionToken: rawSessionToken,
      phoneE164: parsed.e164,
      url,
      expiresInSeconds: ttlSeconds,
      pollIntervalSeconds: 3,
    };
  }

  async getChallengeStatus(
    challengeId: string,
    authorizationHeader: string | undefined,
    clientIp: string,
  ) {
    const pollLimit =
      this.configService.get<number>('app.whatsapp.pollIpLimitPerMinute') || 60;
    const pollRate = await this.redisService.incrementRateLimit(
      `wa:rl:poll:${clientIp || 'unknown'}:${challengeId}`,
      60,
    );
    if (pollRate.count > pollLimit) {
      this.metrics.rateLimitRejections++;
      throw new HttpException(
        'Too many status requests. Please wait a moment before polling again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const token = this.extractBearerToken(authorizationHeader);
    if (!token) {
      throw new NotFoundException('Verification challenge not found');
    }

    const challenge = await this.prisma.whatsappVerificationChallenge.findUnique({
      where: { id: challengeId },
    });

    if (!challenge || !this.constantTimeEqualHex(challenge.statusTokenHash, this.sha256(token))) {
      throw new NotFoundException('Verification challenge not found');
    }

    const now = new Date();
    let effectiveStatus: 'pending' | 'verified' | 'consumed' | 'expired';

    if (challenge.status === WhatsappVerificationStatus.CONSUMED) {
      effectiveStatus = 'consumed';
    } else if (challenge.status === WhatsappVerificationStatus.VERIFIED) {
      effectiveStatus = 'verified';
    } else if (challenge.status === WhatsappVerificationStatus.EXPIRED || challenge.expiresAt <= now) {
      effectiveStatus = 'expired';
      if (challenge.status === WhatsappVerificationStatus.PENDING) {
        await this.prisma.whatsappVerificationChallenge.updateMany({
          where: { id: challenge.id, status: WhatsappVerificationStatus.PENDING },
          data: { status: WhatsappVerificationStatus.EXPIRED },
        });
      }
    } else {
      effectiveStatus = 'pending';
    }

    return {
      status: effectiveStatus,
      expiresInSeconds: Math.max(0, Math.floor((challenge.expiresAt.getTime() - now.getTime()) / 1000)),
      hint: (challenge.lastFailureHint as WhatsappChallengeHint) ?? null,
      fallbackAvailable: true,
    };
  }

  /**
   * Atomically consumes a VERIFIED challenge inside an ongoing transaction.
   * Ensures session binding, purpose match, E.164 phone match, and one-time use.
   */
  async consumeVerifiedChallengeTx(
    tx: Prisma.TransactionClient,
    params: {
      challengeId: string;
      sessionToken: string;
      purpose: OtpPurpose;
      expectedPhoneE164: string;
      consumedByUserId?: string;
      expectedUserId?: string;
    },
  ) {
    const challenge = await tx.whatsappVerificationChallenge.findUnique({
      where: { id: params.challengeId },
    });

    if (!challenge) {
      throw new BadRequestException('WhatsApp verification challenge was not found.');
    }

    const expectedSessionHash = this.sha256(params.sessionToken);
    if (!this.constantTimeEqualHex(challenge.sessionTokenHash, expectedSessionHash)) {
      throw new ForbiddenException('WhatsApp verification does not belong to this signup session.');
    }

    if (params.expectedUserId && challenge.userId && challenge.userId !== params.expectedUserId) {
      throw new ForbiddenException('WhatsApp verification belongs to a different user.');
    }

    if (challenge.purpose !== params.purpose) {
      throw new BadRequestException('WhatsApp verification purpose mismatch.');
    }

    if (challenge.phoneE164 !== params.expectedPhoneE164) {
      throw new BadRequestException(
        'Verified WhatsApp number does not match the submitted mobile number.',
      );
    }

    if (challenge.status === WhatsappVerificationStatus.CONSUMED) {
      throw new BadRequestException('WhatsApp verification challenge has already been used.');
    }

    const now = new Date();
    if (challenge.status !== WhatsappVerificationStatus.VERIFIED) {
      if (challenge.expiresAt <= now) {
        throw new BadRequestException('WhatsApp verification challenge has expired.');
      }
      throw new BadRequestException(
        'WhatsApp verification is still pending. Please send the verification message in WhatsApp or use SMS OTP.',
      );
    }

    const updated = await tx.whatsappVerificationChallenge.updateMany({
      where: {
        id: challenge.id,
        status: WhatsappVerificationStatus.VERIFIED,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        status: WhatsappVerificationStatus.CONSUMED,
        consumedAt: now,
        ...(params.consumedByUserId ? { userId: params.consumedByUserId } : {}),
      },
    });

    if (updated.count !== 1) {
      throw new BadRequestException('WhatsApp verification challenge could not be consumed.');
    }

    this.metrics.challengesConsumed++;
    return challenge;
  }

  async completeAuthenticatedUserVerification(
    userId: string,
    challengeId: string,
    sessionToken: string,
    ipAddress?: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User account not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.consumeVerifiedChallengeTx(tx, {
        challengeId,
        sessionToken,
        purpose: OtpPurpose.LOGIN,
        expectedPhoneE164: user.mobileNumber,
        expectedUserId: userId,
        consumedByUserId: userId,
      });

      await tx.user.update({
        where: { id: userId },
        data: { isMobileVerified: true },
      });
    });

    await this.auditService.log({
      actorUserId: userId,
      action: 'MOBILE_VERIFIED_VIA_WHATSAPP',
      entityType: 'USER',
      entityId: userId,
      metadata: { phoneMasked: redactPhone(user.mobileNumber) },
      ipAddress,
    });

    return { verified: true, mobileNumber: user.mobileNumber };
  }

  verifyWebhookHandshake(mode?: string, token?: string, challenge?: string): string {
    const expectedToken = this.configService.get<string>('app.whatsapp.verifyToken') || '';
    if (
      mode === 'subscribe' &&
      expectedToken.length > 0 &&
      typeof token === 'string' &&
      typeof challenge === 'string' &&
      this.constantTimeEqualStrings(token, expectedToken)
    ) {
      return challenge;
    }
    throw new ForbiddenException('Webhook verification failed');
  }

  async handleWebhookPayload(rawBody: Buffer, signatureHeader: string | undefined) {
    this.metrics.webhookRequests++;

    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      throw new BadRequestException('Empty webhook payload');
    }
    if (rawBody.length > MAX_WEBHOOK_BYTES) {
      throw new PayloadTooLargeException('Webhook payload exceeds 1 MB limit');
    }

    const appSecret = this.configService.get<string>('app.whatsapp.appSecret') || '';
    if (!appSecret) {
      throw new ServiceUnavailableException('WhatsApp webhook secret is not configured');
    }

    const expectedSignature =
      'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

    if (
      !signatureHeader ||
      !this.constantTimeEqualStrings(expectedSignature, signatureHeader.trim())
    ) {
      this.metrics.webhookSignatureFailures++;
      this.logger.warn('Rejected WhatsApp webhook with invalid or missing X-Hub-Signature-256');
      throw new ForbiddenException('Invalid webhook signature');
    }

    let payload: WhatsappWebhookMetaPayload;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as WhatsappWebhookMetaPayload;
    } catch {
      throw new BadRequestException('Malformed webhook JSON');
    }

    if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) {
      return { ok: true };
    }

    const expectedWabaId = this.configService.get<string>('app.whatsapp.wabaId') || '';
    const expectedPhoneId = this.configService.get<string>('app.whatsapp.phoneNumberId') || '';
    const retentionHours =
      this.configService.get<number>('app.whatsapp.retentionHours') || 24;
    const now = new Date();
    const eventExpiry = new Date(now.getTime() + retentionHours * 3600 * 1000);

    await this.prisma.$transaction(async (tx) => {
      for (const entry of payload.entry ?? []) {
        if (expectedWabaId && entry.id && entry.id !== expectedWabaId) {
          this.metrics.webhookWrongRecipient++;
          continue;
        }

        for (const change of entry.changes ?? []) {
          const value = change.value;
          if (!value || change.field !== 'messages') {
            continue;
          }
          const recipientPhoneId = value.metadata?.phone_number_id;
          if (!expectedPhoneId || recipientPhoneId !== expectedPhoneId) {
            this.metrics.webhookWrongRecipient++;
            continue;
          }

          for (const msg of value.messages ?? []) {
            if (!msg?.id) continue;

            // Atomically deduplicate message ID before processing challenge updates
            const dedupe = await tx.whatsappWebhookEvent.createMany({
              data: [
                {
                  messageId: msg.id,
                  wabaId: entry.id ?? null,
                  phoneNumberId: recipientPhoneId ?? null,
                  outcome: 'received',
                  expiresAt: eventExpiry,
                },
              ],
              skipDuplicates: true,
            });

            if (dedupe.count === 0) {
              this.metrics.webhookDuplicatesSkipped++;
              continue;
            }

            if (msg.type !== 'text') {
              await tx.whatsappWebhookEvent.update({
                where: { messageId: msg.id },
                data: { outcome: 'ignored_non_text' },
              });
              continue;
            }

            const bodyText = typeof msg.text?.body === 'string' ? msg.text.body.trim() : '';
            const match = VERIFY_COMMAND_REGEX.exec(bodyText);
            if (!match) {
              await tx.whatsappWebhookEvent.update({
                where: { messageId: msg.id },
                data: { outcome: 'ignored_non_command' },
              });
              continue;
            }

            const codeHash = this.sha256(match[1].toLowerCase());

            // Strictly validate Meta's sender phone (`msg.from`). Never trust `user_id` (BSUID),
            // contact cards, or numbers typed in message body text.
            const senderDigits = metaSenderToDigits(msg.from);
            if (!senderDigits) {
              this.metrics.webhookSenderHidden++;
              await tx.whatsappVerificationChallenge.updateMany({
                where: {
                  codeHash,
                  status: WhatsappVerificationStatus.PENDING,
                  expiresAt: { gt: now },
                },
                data: { lastFailureHint: 'sender_hidden' },
              });
              await tx.whatsappWebhookEvent.update({
                where: { messageId: msg.id },
                data: { outcome: 'sender_hidden' },
              });
              this.logger.warn(
                `Inbound WhatsApp challenge received without sender phone (BSUID/hidden) messageId=${msg.id}`,
              );
              continue;
            }

            const verifiedUpdate = await tx.whatsappVerificationChallenge.updateMany({
              where: {
                codeHash,
                phoneDigits: senderDigits,
                status: WhatsappVerificationStatus.PENDING,
                expiresAt: { gt: now },
              },
              data: {
                status: WhatsappVerificationStatus.VERIFIED,
                verifiedAt: now,
                matchedMessageId: msg.id,
                lastFailureHint: null,
              },
            });

            if (verifiedUpdate.count === 1) {
              this.metrics.challengesVerified++;
              await tx.whatsappWebhookEvent.update({
                where: { messageId: msg.id },
                data: { outcome: 'verified' },
              });
              this.logger.log(
                `Verified inbound WhatsApp challenge messageId=${msg.id} sender=${redactPhone('+' + senderDigits)}`,
              );
              continue;
            }

            // Do not verify on mismatch; mark hint if an active challenge shares codeHash
            const mismatchUpdate = await tx.whatsappVerificationChallenge.updateMany({
              where: {
                codeHash,
                status: WhatsappVerificationStatus.PENDING,
                expiresAt: { gt: now },
              },
              data: { lastFailureHint: 'sender_mismatch' },
            });

            if (mismatchUpdate.count > 0) {
              this.metrics.webhookSenderMismatch++;
            }

            await tx.whatsappWebhookEvent.update({
              where: { messageId: msg.id },
              data: {
                outcome:
                  mismatchUpdate.count > 0 ? 'sender_mismatch' : 'unmatched_or_expired',
              },
            });
          }
        }
      }
    });

    // Commit completed before returning 200 OK. No outbound WhatsApp reply is ever sent.
    return { ok: true };
  }

  async cleanupExpiredRecords() {
    const now = new Date();
    const retentionHours =
      this.configService.get<number>('app.whatsapp.retentionHours') || 24;
    const deleteBefore = new Date(now.getTime() - retentionHours * 3600 * 1000);

    await this.prisma.whatsappVerificationChallenge.updateMany({
      where: {
        status: WhatsappVerificationStatus.PENDING,
        expiresAt: { lte: now },
      },
      data: { status: WhatsappVerificationStatus.EXPIRED },
    });

    await this.prisma.whatsappVerificationChallenge.deleteMany({
      where: {
        OR: [
          { status: WhatsappVerificationStatus.EXPIRED, expiresAt: { lte: deleteBefore } },
          { status: WhatsappVerificationStatus.CONSUMED, consumedAt: { lte: deleteBefore } },
        ],
      },
    });

    await this.prisma.whatsappWebhookEvent.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }

  private async enforceStartRateLimits(params: {
    accountKey: string;
    phoneE164: string;
    ip: string;
  }) {
    const windowSeconds = 3600;
    const windowStart = new Date(Date.now() - windowSeconds * 1000);

    const accountLimit =
      this.configService.get<number>('app.whatsapp.startAccountLimit') || 5;
    const phoneLimit =
      this.configService.get<number>('app.whatsapp.startPhoneLimit') || 5;
    const ipLimit =
      this.configService.get<number>('app.whatsapp.startIpLimit') || 20;

    const [acctRes, phoneRes, ipRes, dbCounts] = await Promise.all([
      this.redisService.incrementRateLimit(`wa:rl:acct:${params.accountKey}`, windowSeconds),
      this.redisService.incrementRateLimit(`wa:rl:phone:${params.phoneE164}`, windowSeconds),
      this.redisService.incrementRateLimit(`wa:rl:ip:${params.ip}`, windowSeconds),
      Promise.all([
        this.prisma.whatsappVerificationChallenge.count({
          where: { pendingSessionId: params.accountKey, createdAt: { gte: windowStart } },
        }),
        this.prisma.whatsappVerificationChallenge.count({
          where: { phoneE164: params.phoneE164, createdAt: { gte: windowStart } },
        }),
        this.prisma.whatsappVerificationChallenge.count({
          where: { clientIp: params.ip, createdAt: { gte: windowStart } },
        }),
      ]),
    ]);

    const [dbAcctCount, dbPhoneCount, dbIpCount] = dbCounts;

    if (
      acctRes.count > accountLimit ||
      dbAcctCount >= accountLimit ||
      phoneRes.count > phoneLimit ||
      dbPhoneCount >= phoneLimit ||
      ipRes.count > ipLimit ||
      dbIpCount >= ipLimit
    ) {
      this.metrics.rateLimitRejections++;
      throw new HttpException(
        'Too many WhatsApp verification requests. Please try again later or use SMS OTP.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private getChallengeTtlSeconds(): number {
    return this.configService.get<number>('app.whatsapp.challengeTtlSeconds') || 600;
  }

  private extractBearerToken(header: string | undefined): string | null {
    if (!header || !header.startsWith('Bearer ')) return null;
    const token = header.slice(7).trim();
    return token.length > 0 ? token : null;
  }

  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private constantTimeEqualHex(aHex: string, bHex: string): boolean {
    if (!aHex || !bHex || aHex.length !== bHex.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(aHex, 'utf8'), Buffer.from(bHex, 'utf8'));
    } catch {
      return false;
    }
  }

  private constantTimeEqualStrings(a: string, b: string): boolean {
    const aDigest = crypto.createHash('sha256').update(a, 'utf8').digest();
    const bDigest = crypto.createHash('sha256').update(b, 'utf8').digest();
    return a.length === b.length && crypto.timingSafeEqual(aDigest, bDigest);
  }
}

