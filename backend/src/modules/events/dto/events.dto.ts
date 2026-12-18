import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EventStatus, SalaryBasis } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateCustomWorkerCategoryDto {
  @ApiProperty({ example: 'Banana Leaf Server' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class EventRoleRequirementDto {
  @ApiProperty({ example: 'Buffet Server' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  categoryName!: string;

  @ApiProperty({ example: 'buffet-server' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  categorySlug!: string;

  @ApiProperty({ example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  workersNeeded!: number;

  @ApiProperty({ example: 600 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  salaryAmount!: number;
}

export class CreateEventDto {
  @ApiProperty({ example: 'Royal Wedding Reception Catering' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title!: string;

  @ApiProperty({ description: 'Event category UUID' })
  @IsUUID()
  eventCategoryId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: '2026-12-28' })
  @IsDateString()
  eventDate!: string;

  @ApiProperty({ example: '16:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be HH:mm (24h)' })
  startTime!: string;

  @ApiProperty({ example: '23:30' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be HH:mm (24h)' })
  endTime!: string;

  @ApiProperty({ example: 'Taj West End Lawn' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  venueName!: string;

  @ApiProperty({ example: '25 Race Course Road' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiProperty({ example: 'Bengaluru' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city!: string;

  @ApiProperty({ example: 'Karnataka' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state!: string;

  @ApiProperty({ example: '560001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  postalCode!: string;

  @ApiPropertyOptional({ example: 12.9845 })
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 77.5844 })
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  @ApiProperty({ example: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  workersRequired!: number;

  @ApiProperty({ example: ['buffet-server', 'table-waiter'] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  workerCategoriesNeeded!: string[];

  @ApiPropertyOptional({ type: [EventRoleRequirementDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EventRoleRequirementDto)
  roleRequirements?: EventRoleRequirementDto[];

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30)
  minExperienceYears?: number = 0;

  @ApiProperty({ example: 1200 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  salaryAmount!: number;

  @ApiProperty({ enum: SalaryBasis })
  @IsEnum(SalaryBasis)
  salaryBasis!: SalaryBasis;

  @ApiProperty()
  @IsBoolean()
  foodAvailable!: boolean;

  @ApiProperty()
  @IsBoolean()
  uniformAvailable!: boolean;

  @ApiProperty()
  @IsBoolean()
  accommodationAvailable!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  additionalInstructions?: string;

  @ApiProperty({ example: '2026-12-26T23:59:00.000Z' })
  @IsDateString()
  applicationClosingDate!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  saveAsDraft?: boolean = false;
}

export class UpdateEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  eventCategoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  startTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  endTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  venueName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  workersRequired?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  workerCategoriesNeeded?: string[];

  @ApiPropertyOptional({ type: [EventRoleRequirementDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EventRoleRequirementDto)
  roleRequirements?: EventRoleRequirementDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30)
  minExperienceYears?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  salaryAmount?: number;

  @ApiPropertyOptional({ enum: SalaryBasis })
  @IsOptional()
  @IsEnum(SalaryBasis)
  salaryBasis?: SalaryBasis;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  foodAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  uniformAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  accommodationAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  additionalInstructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  applicationClosingDate?: string;
}

export class CancelEventDto {
  @ApiProperty({ minLength: 5 })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class OwnerEventsQueryDto {
  @ApiPropertyOptional({
    enum: ['ALL', 'DRAFT', 'UPCOMING', 'ONGOING', 'PAUSED', 'COMPLETED', 'CANCELLED'],
  })
  @IsOptional()
  @IsString()
  tab?: string;

  @ApiPropertyOptional({ enum: EventStatus })
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;
}

export class DiscoverEventsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  eventCategoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  workerCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minSalary?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxSalary?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional({ description: 'Filter events where minExperienceYears <= maxExperience' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxExperience?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  radiusKm?: number;

  @ApiPropertyOptional({ enum: ['latest', 'nearest', 'salary_high', 'salary_low', 'closing_soon'] })
  @IsOptional()
  @IsString()
  sortBy?: 'latest' | 'nearest' | 'salary_high' | 'salary_low' | 'closing_soon' = 'latest';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}
