import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { trim } from '../organisations/settings.dto';

/** A message from the public Contact form. The topic must be one of the topics the platform admin has set. */
export class SubmitContactDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter your name.' }) @MinLength(2, { message: 'Enter your name.' }) @MaxLength(100)
  name!: string;

  @Transform(trim) @IsString() @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(150)
  company?: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Choose the topic closest to your question.' }) @MaxLength(120)
  topic!: string;

  @Transform(trim) @IsString() @MinLength(10, { message: 'Tell us a little more (at least 10 characters).' }) @MaxLength(2000, { message: 'Keep your message under 2,000 characters.' })
  message!: string;

  /** Honeypot. People never fill this in; bots often do. Any value is accepted here and then ignored. */
  @IsOptional() @IsString() @MaxLength(500)
  website?: string;
}

export const CONTACT_STATUSES = ['open', 'closed'] as const;

export class UpdateContactStatusDto {
  @IsIn(CONTACT_STATUSES, { message: 'Choose open or closed.' })
  status!: (typeof CONTACT_STATUSES)[number];
}
