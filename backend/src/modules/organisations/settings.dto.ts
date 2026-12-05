import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsEmail, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min,
  registerDecorator, ValidateIf, ValidateNested, ValidationOptions,
} from 'class-validator';

/** The same format check as the frontend. */
export const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export function isTimeZone(value: unknown): boolean {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function IsTimeZoneName(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({ name: 'isTimeZoneName', target: target.constructor, propertyName, options, validator: { validate: isTimeZone } });
}

export class AddressDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the street address.' }) @MaxLength(200)
  line1!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  line2?: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the city.' }) @MaxLength(100)
  city!: string;

  @Transform(trim) @Matches(UK_POSTCODE, { message: 'Enter a valid UK postcode.' })
  postcode!: string;
}

/** May be left out. Unlike `IsOptional`, `null` is still validated, so it is refused. */
export const optional = () => ValidateIf((_, value) => value !== undefined);

export class UpdateOrganisationDto {
  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the organisation name.' }) @MaxLength(200)
  name?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  legalName?: string;

  @optional() @Transform(trim) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;

  @optional() @IsObject() @ValidateNested() @Type(() => AddressDto)
  address?: AddressDto;

  @optional() @IsTimeZoneName({ message: 'Choose a valid time zone.' })
  timezone?: string;
}

export class UpdateNotificationSettingsDto {
  @optional() @IsArray() @ArrayMaxSize(20)
  @IsInt({ each: true, message: 'Reminder days must be whole numbers.' })
  @Min(0, { each: true, message: 'Reminder days must be between 0 and 365.' })
  @Max(365, { each: true, message: 'Reminder days must be between 0 and 365.' })
  reminderThresholds?: number[];

  @optional() @IsInt({ message: '“Due soon” must be between 1 and 365 days.' })
  @Min(1, { message: '“Due soon” must be between 1 and 365 days.' })
  @Max(365, { message: '“Due soon” must be between 1 and 365 days.' })
  dueSoonDays?: number;

  @optional() @IsArray() @ArrayMaxSize(50)
  @IsEmail({}, { each: true, message: 'One of the recipient emails is not valid.' })
  reminderRecipients?: string[];

  @optional() @IsTimeZoneName({ message: 'Choose a valid time zone.' })
  timezone?: string;
}
