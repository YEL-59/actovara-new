import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile as Uploaded,
  UseInterceptors,
} from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UploadedFile, uploadInterceptor } from '../files/upload';
import { ArchivePropertyDto, CreatePropertyDto, PropertyListQueryDto, UpdatePropertyDto } from './properties.dto';
import { PropertiesService } from './properties.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const PropertyId = () =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Property not found') }));

@Roles(...ORG_USERS)
@Controller('properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  async list(@Tenant() tenant: TenantContext, @Query() query: PropertyListQueryDto) {
    const { items, meta } = await this.properties.list(tenant, query);
    return new ApiResult(items, 'OK', meta);
  }

  @Get(':id')
  get(@Tenant() tenant: TenantContext, @PropertyId() id: string) {
    return this.properties.get(tenant, id);
  }

  @Post()
  async create(@Tenant() tenant: TenantContext, @Body() body: CreatePropertyDto, @By() by: Performer) {
    return new ApiResult(await this.properties.create(tenant, body, by), 'Property created');
  }

  @Patch(':id')
  async update(@Tenant() tenant: TenantContext, @PropertyId() id: string, @Body() body: UpdatePropertyDto, @By() by: Performer) {
    return new ApiResult(await this.properties.update(tenant, id, body, by), 'Property updated');
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  async archive(@Tenant() tenant: TenantContext, @PropertyId() id: string, @Body() body: ArchivePropertyDto, @By() by: Performer) {
    return new ApiResult(await this.properties.archive(tenant, id, body.reason, by), 'Property archived');
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  async restore(@Tenant() tenant: TenantContext, @PropertyId() id: string, @By() by: Performer) {
    return new ApiResult(await this.properties.restore(tenant, id, by), 'Property restored');
  }

  @Post(':id/cover')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(uploadInterceptor('photo'))
  async uploadCover(@Tenant() tenant: TenantContext, @PropertyId() id: string, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    return new ApiResult(await this.properties.uploadCover(tenant, id, file, by), 'Cover photo updated');
  }

  @Delete(':id/cover')
  async removeCover(@Tenant() tenant: TenantContext, @PropertyId() id: string, @By() by: Performer) {
    return new ApiResult(await this.properties.removeCover(tenant, id, by), 'Cover photo removed');
  }
}
