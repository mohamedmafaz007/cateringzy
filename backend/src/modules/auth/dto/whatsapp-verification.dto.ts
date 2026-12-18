import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OtpPurpose } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class StartWhatsappVerificationDto {
  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  mobileNumber!: string;

  @ApiPropertyOptional({
    example: 'IN',
    description: 'ISO 3166-1 alpha-2 country code from UI country selector when local digits are supplied',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, { message: 'countryCode must be a 2-letter ISO country code' })
  countryCode?: string;

  @ApiProperty({ enum: OtpPurpose })
  @IsEnum(OtpPurpose)
  purpose!: OtpPurpose;

  @ApiPropertyOptional({
    description: 'Optional existing pending signup session identifier to rebind a fresh challenge',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  pendingSessionId?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'User consent acknowledging WhatsApp inbound verification and short retention',
  })
  @IsOptional()
  @IsBoolean()
  consentAccepted?: boolean;
}

export class CompleteWhatsappVerificationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  sessionToken!: string;
}

