import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Applicability } from '../../generated/prisma/client';
import { optional, trim } from '../organisations/settings.dto';

const OVERRIDE_MESSAGE = 'Renewal interval must be between 1 and 240 months.';

export class UpdateRequirementDto {
  @IsIn(['applicable', 'not_applicable'], { message: 'Choose whether this applies.' })
  applicability!: Applicability;

  @optional() @Transform(trim) @IsString() @MaxLength(500)
  naReason?: string;

  /** Left out keeps the current override; `null` removes it. */
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt({ message: OVERRIDE_MESSAGE }) @Min(1, { message: OVERRIDE_MESSAGE }) @Max(240, { message: OVERRIDE_MESSAGE })
  renewalMonthsOverride?: number | null;
}
