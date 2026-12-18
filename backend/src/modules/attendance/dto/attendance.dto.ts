import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class MarkAttendanceDto {
  @ApiProperty({ enum: [AttendanceStatus.PRESENT, AttendanceStatus.ABSENT] })
  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class BulkAttendanceItemDto {
  @ApiProperty()
  @IsUUID()
  workerProfileId!: string;

  @ApiProperty({ enum: [AttendanceStatus.PRESENT, AttendanceStatus.ABSENT] })
  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class BulkMarkAttendanceDto {
  @ApiProperty({ type: [BulkAttendanceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkAttendanceItemDto)
  items!: BulkAttendanceItemDto[];
}

export class CompleteEventDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Set true only when owner explicitly confirms completing event despite unmarked attendance',
  })
  @IsOptional()
  @IsBoolean()
  confirmIncomplete?: boolean = false;
}
