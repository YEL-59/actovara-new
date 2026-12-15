import { Body, Controller, Get, Header, HttpCode, HttpStatus, Module, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { requestInfo } from '../audit/request-info';
import { By } from '../auth/auth-context';
import { Public } from '../auth/public.decorator';
import { RateLimit } from '../auth/rate-limit';
import { ORG_ADMIN, Roles, Tenant } from '../auth/roles';
import { optional, trim } from '../organisations/settings.dto';
import { SharingService } from './sharing.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export class CreateShareLinkDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Choose an expiry date in the future.' }) @MaxLength(40)
  expiresAt!: string;

  @optional() @IsString() @MinLength(8, { message: 'Use at least 8 characters for the password.' }) @MaxLength(128)
  password?: string;
}

export class OpenShareLinkDto {
  @optional() @IsString() @MaxLength(128)
  password?: string;
}

const Id = (message: string) =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException(message) }));

@Roles(...ORG_ADMIN)
@Controller()
export class SharingController {
  constructor(private readonly sharing: SharingService) {}

  @Get('properties/:id/share-links')
  list(@Tenant() tenant: TenantContext, @Id('Property not found') id: string) {
    return this.sharing.list(tenant, id);
  }

  @Post('properties/:id/share-links')
  async create(@Tenant() tenant: TenantContext, @Id('Property not found') id: string, @Body() body: CreateShareLinkDto, @By() by: Performer) {
    return new ApiResult(await this.sharing.create(tenant, id, body, by), 'Share link created. Copy it now: it will not be shown again.');
  }

  @Post('share-links/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revoke(@Tenant() tenant: TenantContext, @Id('Share link not found') id: string, @By() by: Performer) {
    return new ApiResult(await this.sharing.revoke(tenant, id, by), 'Share link revoked');
  }

  @Get('share-links/:id/accesses')
  accesses(@Tenant() tenant: TenantContext, @Id('Share link not found') id: string) {
    return this.sharing.accesses(tenant, id);
  }
}

@Public()
@Controller('public/share')
export class PublicShareController {
  constructor(private readonly sharing: SharingService) {}

  @Post(':token')
  @HttpCode(HttpStatus.OK)
  @RateLimit(30)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  view(@Param('token') token: string, @Body() body: OpenShareLinkDto, @Req() req: Request) {
    return this.sharing.publicView(token, body.password, requestInfo(req), String(req.headers['user-agent'] ?? 'unknown'));
  }
}

@Module({
  controllers: [SharingController, PublicShareController],
  providers: [SharingService],
})
export class SharingModule {}
