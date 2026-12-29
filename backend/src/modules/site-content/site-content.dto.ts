import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { optional, trim } from '../organisations/settings.dto';

/** Company details, footer and the sign-in panel. Every field is optional so one field can be changed alone. */
export class UpdateSiteDto {
  @optional() @Transform(trim) @IsString() @MaxLength(200)
  companyName?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(500)
  registeredAddress?: string;

  @optional() @Transform(trim) @ValidateIf((_, value) => value !== '') @IsEmail({}, { message: 'Enter a valid support email address, or leave it empty.' }) @MaxLength(254)
  supportEmail?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(40)
  phone?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(300)
  footerText?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(120)
  authBadge?: string;

  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter the sign-in headline.' }) @MaxLength(200)
  authHeadline?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(400)
  authIntro?: string;

  @optional() @IsArray() @ArrayMaxSize(3, { message: 'Use up to three highlights.' }) @IsString({ each: true }) @MaxLength(200, { each: true })
  authHighlights?: string[];

  @optional() @Transform(trim) @IsString() @MaxLength(300)
  authFooterLine?: string;

  @optional() @IsArray() @ArrayMinSize(1, { message: 'Add at least one topic.' }) @ArrayMaxSize(10, { message: 'Use up to ten topics.' }) @IsString({ each: true }) @MaxLength(120, { each: true })
  contactTopics?: string[];
}

export class UpdateLegalPageDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a title.' }) @MaxLength(200)
  title!: string;

  @IsString() @IsNotEmpty({ message: 'Enter the page text.' }) @MaxLength(20000)
  body!: string;
}

export const LEGAL_SLUGS = ['privacy', 'terms', 'cookies', 'contact', 'support'] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];
