import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { optional, trim } from '../organisations/settings.dto';
import type { RequirementStatus } from '../status/status.engine';

const STATUSES: RequirementStatus[] = ['valid', 'due_soon', 'overdue', 'missing', 'not_applicable', 'store_only'];

/** Multipart sends empty strings for blank inputs. */
const blankToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class UploadCertificateDto {
  @IsUUID(undefined, { message: 'Choose a requirement.' })
  requirementId!: string;

  @Transform(trim) @IsString({ message: 'Enter the inspection or issue date.' }) @MaxLength(40)
  issueDate!: string;

  @Transform(blankToUndefined) @optional() @IsString() @MaxLength(40)
  expiryDate?: string;

  @Transform(blankToUndefined) @optional() @IsString() @MaxLength(40)
  reviewDate?: string;

  @Transform(blankToUndefined) @optional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class CertificateListQueryDto {
  @optional() @IsUUID()
  propertyId?: string;

  @optional() @IsUUID()
  typeId?: string;

  @optional() @IsIn(STATUSES)
  status?: RequirementStatus;

  @optional() @IsIn(['true', 'false'])
  current?: 'true' | 'false';

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;

  @optional() @IsIn(['urgent', 'expiry', 'uploaded'])
  sort?: 'urgent' | 'expiry' | 'uploaded';

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

export class CertificateSummaryQueryDto {
  @optional() @IsUUID()
  propertyId?: string;
}
