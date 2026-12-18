import { plainToInstance } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MinLength, validateSync } from 'class-validator';

class EnvironmentVariables {
  @IsOptional()
  @IsIn(['development', 'staging', 'production', 'test'])
  NODE_ENV?: string;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsOptional()
  @IsString()
  DIRECT_URL?: string;

  @IsString()
  @MinLength(16)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(16)
  JWT_REFRESH_SECRET!: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  WHATSAPP_VERIFICATION_ENABLED?: string;

  @IsOptional()
  @IsString()
  WA_BUSINESS_NUMBER?: string;

  @IsOptional()
  @IsString()
  WA_WABA_ID?: string;

  @IsOptional()
  @IsString()
  WA_PHONE_NUMBER_ID?: string;

  @IsOptional()
  @IsString()
  META_APP_SECRET?: string;

  @IsOptional()
  @IsString()
  WA_VERIFY_TOKEN?: string;
}

export function validateEnv(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.toString()}`);
  }
  if (config.WHATSAPP_VERIFICATION_ENABLED === 'true') {
    const requiredKeys = [
      'WA_BUSINESS_NUMBER',
      'WA_PHONE_NUMBER_ID',
      'META_APP_SECRET',
      'WA_VERIFY_TOKEN',
    ];
    for (const key of requiredKeys) {
      const val = String(config[key] ?? '').trim();
      if (!val || val.startsWith('REPLACE_WITH_')) {
        throw new Error(
          `Environment validation failed: ${key} must be configured when WHATSAPP_VERIFICATION_ENABLED=true`,
        );
      }
    }
  }
  return config;
}
