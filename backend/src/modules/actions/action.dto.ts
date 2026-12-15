import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ActionSource, ActionStatus, CompletionMethod, Priority } from '../../generated/prisma/client';
import { optional, trim } from '../organisations/settings.dto';

const blankToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class CreateActionDto {
  @IsUUID(undefined, { message: 'Choose a property.' })
  propertyId!: string;

  @Transform(blankToUndefined) @optional() @IsUUID(undefined, { message: 'Choose a valid certificate.' })
  certificateId?: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a title.' }) @MaxLength(200)
  title!: string;

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  description?: string;

  @IsEnum(ActionSource, { message: 'Choose a valid source.' })
  source!: ActionSource;

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  sourceRef?: string;

  @IsEnum(Priority, { message: 'Choose a priority.' })
  priority!: Priority;

  @IsUUID(undefined, { message: 'Choose an active owner.' })
  ownerId!: string;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Choose a due date.' }) @MaxLength(40)
  dueDate!: string;

  @optional() @IsBoolean()
  evidenceRequired?: boolean;
}

export class UpdateActionDto {
  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter a title.' }) @MaxLength(200)
  title?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  description?: string;

  @optional() @IsEnum(Priority, { message: 'Choose a priority.' })
  priority?: Priority;

  @optional() @IsUUID(undefined, { message: 'Choose an active owner.' })
  ownerId?: string;

  @optional() @Transform(trim) @IsString() @IsNotEmpty({ message: 'Choose a due date.' }) @MaxLength(40)
  dueDate?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(1000)
  dueDateReason?: string;

  @optional() @IsBoolean()
  evidenceRequired?: boolean;
}

export class ActionListQueryDto {
  @optional() @IsUUID()
  propertyId?: string;

  @optional() @IsIn([...Object.values(ActionStatus), 'not_closed'])
  status?: ActionStatus | 'not_closed';

  @optional() @IsEnum(Priority)
  priority?: Priority;

  @optional() @IsUUID()
  ownerId?: string;

  @optional() @IsIn(['true', 'false'])
  overdue?: 'true' | 'false';

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;

  @optional() @IsIn(['due', 'priority', 'created'])
  sort?: 'due' | 'priority' | 'created';

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

export class ProgressUpdateDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Write an update.' }) @MaxLength(5000)
  body!: string;

  @optional() @IsIn(['in_progress'])
  status?: 'in_progress';
}

export class AttachmentDto {
  @Transform(blankToUndefined) @optional() @IsString() @MaxLength(1000)
  description?: string;
}

export class EvidenceDto {
  @Transform(trim) @IsString({ message: 'Describe what the evidence shows.' }) @IsNotEmpty({ message: 'Describe what the evidence shows.' }) @MaxLength(1000)
  description!: string;
}

export class CompletionDto {
  @IsEnum(CompletionMethod, { message: 'Choose how the work was completed.' })
  method!: CompletionMethod;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Write a completion note.' }) @MaxLength(5000)
  note!: string;
}

export class VerifyDto {
  @IsIn(['accept', 'request_more'])
  decision!: 'accept' | 'request_more';

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  summary?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(5000)
  reason?: string;

  @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  acceptedEvidenceIds!: string[];

  @optional() @IsBoolean()
  requireEvidence?: boolean;
}

export class ReopenDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Give a reason for reopening.' }) @MaxLength(2000)
  reason!: string;
}
