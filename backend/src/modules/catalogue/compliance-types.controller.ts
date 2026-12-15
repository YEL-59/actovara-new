import { Body, Controller, Get, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { Performer } from '../audit/audit.service';
import { AuthContext, By, CurrentAuth, dbContextFor } from '../auth/auth-context';
import { ANY_USER, Roles } from '../auth/roles';
import { ComplianceTypeQueryDto, CreateComplianceTypeDto, UpdateComplianceTypeDto } from './compliance-types.dto';
import { ComplianceTypesService } from './compliance-types.service';

@Controller('compliance-types')
export class ComplianceTypesController {
  constructor(private readonly types: ComplianceTypesService) {}

  @Get()
  @Roles(...ANY_USER)
  list(@CurrentAuth() auth: AuthContext, @Query() query: ComplianceTypeQueryDto) {
    return this.types.list(dbContextFor(auth.orgId), query.active === undefined ? undefined : query.active === 'true');
  }

  @Post()
  @Roles('platform_admin', 'org_admin')
  async create(@CurrentAuth() auth: AuthContext, @Body() body: CreateComplianceTypeDto, @By() by: Performer) {
    const { view, message } = await this.types.create(dbContextFor(auth.orgId), body, by);
    return new ApiResult(view, message);
  }

  @Patch(':id')
  @Roles('platform_admin', 'org_admin')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Document type not found') }))
    id: string,
    @Body() body: UpdateComplianceTypeDto,
    @By() by: Performer,
  ) {
    const { view, message } = await this.types.update(dbContextFor(auth.orgId), id, body, by);
    return new ApiResult(view, message);
  }
}
