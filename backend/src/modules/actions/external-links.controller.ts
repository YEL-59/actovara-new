import { Body, Controller, Get, Header, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Post, Req, UploadedFile as Uploaded, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { requestInfo } from '../audit/request-info';
import { By } from '../auth/auth-context';
import { Public } from '../auth/public.decorator';
import { RateLimit } from '../auth/rate-limit';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UploadedFile, uploadInterceptor } from '../files/upload';
import { ExternalCommentDto, ExternalCompletionDto, ExternalEvidenceDto, SendActionLinkDto } from './external-links.dto';
import { ExternalLinksService } from './external-links.service';
import { LINK_READS, LINK_WRITES, PublicActionService } from './public-action.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const Id = (name: string, message: string) =>
  Param(name, new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException(message) }));

@Roles(...ORG_USERS)
@Controller()
export class ExternalLinksController {
  constructor(private readonly links: ExternalLinksService) {}

  @Get('actions/:id/external-links')
  list(@Tenant() tenant: TenantContext, @Id('id', 'Action not found') id: string) {
    return this.links.list(tenant, id);
  }

  @Post('actions/:id/external-links')
  async send(@Tenant() tenant: TenantContext, @Id('id', 'Action not found') id: string, @Body() body: SendActionLinkDto, @By() by: Performer) {
    return new ApiResult(await this.links.send(tenant, id, body, by), `Email queued for ${body.name}`);
  }

  @Post('external-links/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revoke(@Tenant() tenant: TenantContext, @Id('id', 'Link not found') id: string, @By() by: Performer) {
    return new ApiResult(await this.links.revoke(tenant, id, by), 'Link withdrawn');
  }
}

/** No session: the secret in the address is the only key. */
@Public()
@Controller('public/action-links/:token')
export class PublicActionController {
  constructor(private readonly page: PublicActionService) {}

  @Get()
  @RateLimit(LINK_READS)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  view(@Param('token') token: string, @Req() req: Request) {
    return this.page.view(token, requestInfo(req));
  }

  @Post('comments')
  @HttpCode(HttpStatus.OK)
  @RateLimit(LINK_WRITES)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  async comment(@Param('token') token: string, @Body() body: ExternalCommentDto, @Req() req: Request) {
    return new ApiResult(await this.page.comment(token, body.body, requestInfo(req)), 'Comment sent');
  }

  @Post('evidence')
  @HttpCode(HttpStatus.OK)
  @RateLimit(LINK_WRITES)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(uploadInterceptor('document'))
  async evidence(@Param('token') token: string, @Body() body: ExternalEvidenceDto, @Req() req: Request, @Uploaded() file?: UploadedFile) {
    return new ApiResult(await this.page.uploadEvidence(token, body.description, file, requestInfo(req)), 'File uploaded');
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @RateLimit(LINK_WRITES)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  async complete(@Param('token') token: string, @Body() body: ExternalCompletionDto, @Req() req: Request) {
    return new ApiResult(await this.page.complete(token, body.note, requestInfo(req)), 'Thank you. Completion sent for review.');
  }

  @Get('files/:fileId')
  @RateLimit(LINK_READS)
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex')
  @Header('Cache-Control', 'no-store')
  fileUrl(@Param('token') token: string, @Id('fileId', 'File not found') fileId: string, @Req() req: Request) {
    return this.page.fileUrl(token, fileId, requestInfo(req));
  }
}
