import { Transform, Type } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PropertyType } from '../../generated/prisma/client';
import { optional, trim } from '../organisations/settings.dto';

const MONTHS_MESSAGE = 'Enter a renewal cycle between 1 and 120 months.';
const TYPES_MESSAGE = 'Choose at least one property type.';

const hasValue = (_: unknown, value: unknown) => value !== undefined && value !== null;

export class CreateComplianceTypeDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a name.' }) @MaxLength(120)
  name!: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a short code.' }) @MaxLength(30)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Use letters, numbers, hyphens or underscores in the code.' })
  code!: string;

  @optional() @Transform(trim) @IsString() @MaxLength(80)
  category?: string;

  @IsArray({ message: TYPES_MESSAGE }) @ArrayNotEmpty({ message: TYPES_MESSAGE }) @ArrayUnique()
  @IsEnum(PropertyType, { each: true, message: 'Choose valid property types.' })
  applicableTo!: PropertyType[];

  @IsBoolean({ message: 'Say whether the document is only stored.' })
  storeOnly!: boolean;

  @ValidateIf(hasValue) @IsInt({ message: MONTHS_MESSAGE }) @Min(1, { message: MONTHS_MESSAGE }) @Max(120, { message: MONTHS_MESSAGE })
  defaultRenewalMonths?: number | null;

  @optional() @IsBoolean()
  affectsRag?: boolean;

  @optional() @IsInt() @Min(0) @Max(10_000)
  sortOrder?: number;

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  legislation?: string;
}

export class UpdateComplianceTypeDto {
  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a name.' }) @MaxLength(120)
  name?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(80)
  category?: string;

  @optional() @IsArray({ message: TYPES_MESSAGE }) @ArrayNotEmpty({ message: TYPES_MESSAGE }) @ArrayUnique()
  @IsEnum(PropertyType, { each: true, message: 'Choose valid property types.' })
  applicableTo?: PropertyType[];

  @optional() @IsBoolean()
  storeOnly?: boolean;

  @ValidateIf(hasValue) @IsInt({ message: MONTHS_MESSAGE }) @Min(1, { message: MONTHS_MESSAGE }) @Max(120, { message: MONTHS_MESSAGE })
  defaultRenewalMonths?: number | null;

  @optional() @IsBoolean()
  affectsRag?: boolean;

  @optional() @IsBoolean()
  active?: boolean;

  @optional() @IsInt() @Min(0) @Max(10_000)
  sortOrder?: number;

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  legislation?: string;
}

export class ComplianceTypeQueryDto {
  @optional() @Type(() => String) @IsIn(['true', 'false'])
  active?: 'true' | 'false';
}
