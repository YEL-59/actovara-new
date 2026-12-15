import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export type TokenKind = 'invite' | 'password_reset';

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;
}

export class TokenTypeDto {
  @IsIn(['invite', 'password_reset'])
  type!: TokenKind;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  token!: string;

  @IsString({ message: 'Enter a password.' })
  @MaxLength(200, { message: 'The password is too long.' })
  password!: string;
}

export class AcceptInviteDto extends ResetPasswordDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Enter your full name.' })
  @IsNotEmpty({ message: 'Enter your full name.' })
  @MaxLength(120)
  name!: string;
}
