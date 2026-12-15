import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PropertyType } from '../../generated/prisma/client';
import { AddressDto, optional, trim } from '../organisations/settings.dto';

export const PRESET_COVER_RE = /^\/images\/properties\/[a-z0-9-]+\.(?:svg|png|jpg|jpeg|webp)$/i;

export class PropertyContactDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the contact name.' }) @MaxLength(120)
  name!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(80)
  role?: string;

  @IsOptional() @Transform(trim) @ValidateIf((_, v) => v !== '' && v !== undefined)
  @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;
}

export class CreatePropertyDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the property name.' }) @MaxLength(200)
  name!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  reference?: string;

  @IsObject({ message: 'Enter the property address.' }) @ValidateNested() @Type(() => AddressDto)
  address!: AddressDto;

  @IsEnum(PropertyType, { message: 'Choose a valid property type.' })
  type!: PropertyType;

  @IsOptional() @IsInt({ message: 'Enter a whole number of units.' }) @Min(0) @Max(10_000)
  units?: number;

  @IsOptional() @IsInt({ message: 'Enter a whole number of floors.' }) @Min(0) @Max(10_000)
  floors?: number;

  @IsOptional() @ValidateIf((_, v) => v !== '' && v !== null && v !== undefined)
  @IsUUID('4', { message: 'Choose a valid manager.' })
  managerId?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => PropertyContactDto)
  contacts?: PropertyContactDto[];

  @IsOptional() @Transform(trim) @ValidateIf((_, v) => v !== '' && v !== undefined)
  @Matches(PRESET_COVER_RE, { message: 'Choose a valid preset cover image.' })
  coverImageUrl?: string;
}

export class UpdatePropertyDto {
  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the property name.' }) @MaxLength(200)
  name?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  reference?: string;

  @optional() @IsObject({ message: 'Enter the property address.' }) @ValidateNested() @Type(() => AddressDto)
  address?: AddressDto;

  @optional() @IsEnum(PropertyType, { message: 'Choose a valid property type.' })
  type?: PropertyType;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt({ message: 'Enter a whole number of units.' }) @Min(0) @Max(10_000)
  units?: number | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt({ message: 'Enter a whole number of floors.' }) @Min(0) @Max(10_000)
  floors?: number | null;

  @IsOptional() @ValidateIf((_, v) => v !== '' && v !== null && v !== undefined)
  @IsUUID('4', { message: 'Choose a valid manager.' })
  managerId?: string | null;

  @optional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => PropertyContactDto)
  contacts?: PropertyContactDto[];

  @IsOptional() @Transform(trim) @ValidateIf((_, v) => v !== '' && v !== undefined)
  @Matches(PRESET_COVER_RE, { message: 'Choose a valid preset cover image.' })
  coverImageUrl?: string;
}

export class ArchivePropertyDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  reason?: string;
}

export class PropertyListQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;

  @IsOptional() @IsEnum(PropertyType)
  type?: PropertyType;

  @IsOptional() @IsIn(['red', 'amber', 'green'])
  rag?: 'red' | 'amber' | 'green';

  @IsOptional() @IsIn(['has_open', 'has_overdue', 'none'])
  actionStatus?: 'has_open' | 'has_overdue' | 'none';

  @IsOptional() @IsIn(['active', 'archived', 'all'])
  status?: 'active' | 'archived' | 'all';

  @IsOptional() @IsIn(['address', 'name', 'next_due', 'rag', 'open_actions'])
  sort?: 'address' | 'name' | 'next_due' | 'rag' | 'open_actions';

  @IsOptional() @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}
