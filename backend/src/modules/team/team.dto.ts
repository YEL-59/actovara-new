import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { optional, trim } from '../organisations/settings.dto';

const ORG_ROLES = ['org_admin', 'manager'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export class TeamQueryDto {
  @IsOptional() @IsIn(['active'])
  status?: 'active';
}

export class InviteDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Enter their name.' }) @MaxLength(120)
  name!: string;

  @Transform(trim) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email!: string;

  @IsIn(ORG_ROLES, { message: 'Choose Org Admin or Manager.' })
  role!: OrgRole;
}

export class UpdateMemberDto {
  @optional() @IsIn(ORG_ROLES, { message: 'Choose Org Admin or Manager.' })
  role?: OrgRole;

  @optional() @IsIn(['active', 'deactivated'])
  status?: 'active' | 'deactivated';
}
