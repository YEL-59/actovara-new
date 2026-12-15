import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile as Uploaded, UseInterceptors } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_ADMIN, ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UploadedFile, uploadInterceptor } from '../files/upload';
import { ActionListQueryDto, AttachmentDto, CompletionDto, CreateActionDto, EvidenceDto, ProgressUpdateDto, ReopenDto, UpdateActionDto, VerifyDto } from './action.dto';
import { ActionsService } from './actions.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const Id = (name = 'id', message = 'Action not found') =>
  Param(name, new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException(message) }));

@Roles(...ORG_USERS)
@Controller('actions')
export class ActionsController {
  constructor(private readonly actions: ActionsService) {}

  @Get()
  async list(@Tenant() tenant: TenantContext, @Query() query: ActionListQueryDto) {
    const { items, meta } = await this.actions.list(tenant, query);
    return new ApiResult(items, 'OK', meta);
  }

  @Get(':id')
  get(@Tenant() tenant: TenantContext, @Id() id: string) {
    return this.actions.get(tenant, id);
  }

  @Post()
  async create(@Tenant() tenant: TenantContext, @Body() body: CreateActionDto, @By() by: Performer) {
    const action = await this.actions.create(tenant, body, by);
    return new ApiResult(action, `${action.reference} created`);
  }

  @Patch(':id')
  async update(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: UpdateActionDto, @By() by: Performer) {
    return new ApiResult(await this.actions.update(tenant, id, body, by), 'Action updated');
  }

  @Post(':id/updates')
  async addUpdate(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: ProgressUpdateDto, @By() by: Performer) {
    return new ApiResult(await this.actions.addUpdate(tenant, id, body, by), 'Update added');
  }

  @Post(':id/attachments')
  @UseInterceptors(uploadInterceptor('document'))
  async addAttachment(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: AttachmentDto, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    return new ApiResult(await this.actions.addAttachment(tenant, id, body.description, file, by), 'Attachment added');
  }

  @Post(':id/evidence')
  @UseInterceptors(uploadInterceptor('document'))
  async addEvidence(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: EvidenceDto, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    return new ApiResult(await this.actions.addEvidence(tenant, id, body.description, file, by), 'Evidence uploaded');
  }

  @Get(':id/files/:fileId')
  fileUrl(@Tenant() tenant: TenantContext, @Id() id: string, @Id('fileId', 'File not found') fileId: string, @By() by: Performer) {
    return this.actions.fileUrl(tenant, id, fileId, by);
  }

  @Post(':id/request-verification')
  @HttpCode(HttpStatus.OK)
  async requestVerification(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: CompletionDto, @By() by: Performer) {
    return new ApiResult(await this.actions.requestVerification(tenant, id, body, by), 'Sent for verification');
  }

  @Post(':id/verify')
  @Roles(...ORG_ADMIN)
  @HttpCode(HttpStatus.OK)
  async verify(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: VerifyDto, @By() by: Performer) {
    const action = await this.actions.verify(tenant, id, body, by);
    return new ApiResult(action, body.decision === 'accept' ? `${action.reference} closed` : 'Returned to the owner for more evidence');
  }

  @Post(':id/reopen')
  @Roles(...ORG_ADMIN)
  @HttpCode(HttpStatus.OK)
  async reopen(@Tenant() tenant: TenantContext, @Id() id: string, @Body() body: ReopenDto, @By() by: Performer) {
    const action = await this.actions.reopen(tenant, id, body, by);
    return new ApiResult(action, `${action.reference} reopened`);
  }
}
