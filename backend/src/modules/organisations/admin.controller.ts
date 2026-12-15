import { Body, Controller, Get, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { PLATFORM_ADMIN, Roles } from '../auth/roles';
import { CreateOrganisationDto, OrganisationQueryDto, UpdateTenantDto } from './admin.dto';
import { AdminService } from './admin.service';

@Roles(...PLATFORM_ADMIN)
@Controller('admin/organisations')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get()
  list(@Query() query: OrganisationQueryDto) {
    return this.admin.list(query);
  }

  @Post()
  async create(@Body() body: CreateOrganisationDto, @By() by: Performer) {
    return new ApiResult(await this.admin.create(body, by), 'Organisation created and invitation sent');
  }

  @Patch(':id')
  async update(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Organisation not found') }))
    id: string,
    @Body() body: UpdateTenantDto,
    @By() by: Performer,
  ) {
    return new ApiResult(await this.admin.update(id, body, by), 'Organisation updated');
  }
}
