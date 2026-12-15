import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';
import { ContactRole } from '../../generated/prisma/client';
import { optional, trim } from '../organisations/settings.dto';

const DAYS_MESSAGE = 'Choose how long the link stays valid (1–90 days).';

export class SendActionLinkDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the contact’s name.' }) @MaxLength(120)
  name!: string;

  @Transform(trim) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email!: string;

  @IsEnum(ContactRole, { message: 'Choose who the contact is.' })
  role!: ContactRole;

  @optional() @Transform(trim) @IsString() @MaxLength(120)
  company?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(2000)
  message?: string;

  @IsInt({ message: DAYS_MESSAGE }) @Min(1, { message: DAYS_MESSAGE }) @Max(90, { message: DAYS_MESSAGE })
  days!: number;

  @IsBoolean()
  allowEvidence!: boolean;
}

export class ExternalCommentDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Write a comment.' }) @MaxLength(5000)
  body!: string;
}

export class ExternalEvidenceDto {
  @Transform(trim) @IsString({ message: 'Describe what the photo or document shows.' }) @IsNotEmpty({ message: 'Describe what the photo or document shows.' }) @MaxLength(1000)
  description!: string;
}

export class ExternalCompletionDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Describe what was done and when.' }) @MaxLength(5000)
  note!: string;
}
