import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  trustProxy: process.env.TRUST_PROXY || 'false',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:8080')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  whatsapp: {
    enabled: process.env.WHATSAPP_VERIFICATION_ENABLED === 'true',
    businessNumber: (process.env.WA_BUSINESS_NUMBER || '').replace(/[^0-9]/g, ''),
    wabaId: (process.env.WA_WABA_ID || '').trim(),
    phoneNumberId: (process.env.WA_PHONE_NUMBER_ID || '').trim(),
    appSecret: process.env.META_APP_SECRET || '',
    verifyToken: process.env.WA_VERIFY_TOKEN || '',
    challengeTtlSeconds: parseInt(process.env.WA_CHALLENGE_TTL_SECONDS || '600', 10),
    retentionHours: parseInt(process.env.WA_RETENTION_HOURS || '24', 10),
    startAccountLimit: parseInt(process.env.WA_START_ACCOUNT_LIMIT || '5', 10),
    startPhoneLimit: parseInt(process.env.WA_START_PHONE_LIMIT || '5', 10),
    startIpLimit: parseInt(process.env.WA_START_IP_LIMIT || '20', 10),
    pollIpLimitPerMinute: parseInt(process.env.WA_POLL_LIMIT_PER_MIN || '60', 10),
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || '',
    refreshSecret: process.env.JWT_REFRESH_SECRET || '',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresInDays: parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS || '30', 10),
  },
  otp: {
    provider: process.env.SMS_PROVIDER || 'console', // 'console' | 'twilio' | 'msg91'
    expiresMinutes: parseInt(process.env.OTP_EXPIRES_MINUTES || '10', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFromNumber: process.env.TWILIO_FROM_NUMBER || '',
    msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
    msg91TemplateId: process.env.MSG91_TEMPLATE_ID || '',
  },
  redis: {
    enabled: process.env.REDIS_ENABLED === 'true',
    url: process.env.REDIS_URL || '',
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },
  storage: {
    driver: process.env.STORAGE_DRIVER || 'local', // 'local' | 's3'
    localUploadDir: process.env.LOCAL_UPLOAD_DIR || './uploads',
    publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:3000',
    s3Bucket: process.env.S3_BUCKET || '',
    s3Region: process.env.S3_REGION || 'auto',
    s3Endpoint: process.env.S3_ENDPOINT || '',
    s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    s3PublicUrl: process.env.S3_PUBLIC_URL || '',
    maxFileSizeMb: parseInt(process.env.MAX_UPLOAD_SIZE_MB || '5', 10),
  },
  throttle: {
    ttlMs: parseInt(process.env.THROTTLE_TTL_MS || '60000', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
  reminders: {
    leadTimeMinutes: parseInt(process.env.EVENT_REMINDER_LEAD_MINUTES || '60', 10),
    pollIntervalMs: parseInt(process.env.EVENT_REMINDER_POLL_MS || '60000', 10),
    eventTimezoneOffsetMinutes: parseInt(
      process.env.EVENT_TIMEZONE_OFFSET_MINUTES || '330',
      10,
    ),
  },
}));
