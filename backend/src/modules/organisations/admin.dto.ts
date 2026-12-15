import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsNotEmpty, IsObject, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AddressDto, optional, trim } from './settings.dto';

const STATUSES = ['active', 'suspended'] as const;
const SEATS = 'Seat limit must be between 1 and 500.';

export class CreateOrganisationDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the organisation name.' }) @MaxLength(200)
  name!: string;

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  legalName?: string;

  @Transform(trim) @IsEmail({}, { message: 'Enter a valid organisation email address.' }) @MaxLength(254)
  email!: string;

  @optional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;

  @IsObject({ message: 'Enter the address.' }) @ValidateNested() @Type(() => AddressDto)
  address!: AddressDto;

  @optional() @IsInt({ message: SEATS }) @Min(1, { message: SEATS }) @Max(500, { message: SEATS })
  seatLimit?: number;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the first admin’s name.' }) @MaxLength(120)
  adminName!: string;

  @Transform(trim) @IsEmail({}, { message: 'Enter a valid admin email address.' }) @MaxLength(254)
  adminEmail!: string;
}

export class UpdateTenantDto {
  @optional() @IsIn(STATUSES, { message: 'Choose active or suspended.' })
  status?: (typeof STATUSES)[number];

  @optional() @IsInt({ message: SEATS }) @Min(1, { message: SEATS }) @Max(500, { message: SEATS })
  seatLimit?: number;
}

export class OrganisationQueryDto {
  @optional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;

  @optional() @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}
