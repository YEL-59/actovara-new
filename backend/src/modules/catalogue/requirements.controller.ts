import { Body, Controller, Get, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UpdateRequirementDto } from './requirements.dto';
import { RequirementsService } from './requirements.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const Id = (message: string) =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException(message) }));

@Roles(...ORG_USERS)
@Controller()
export class RequirementsController {
  constructor(private readonly requirements: RequirementsService) {}

  @Get('properties/:id/requirements')
  list(@Tenant() tenant: TenantContext, @Id('Property not found') id: string) {
    return this.requirements.listForProperty(tenant, id);
  }

  @Patch('requirements/:id')
  async update(@Tenant() tenant: TenantContext, @Id('Requirement not found') id: string, @Body() body: UpdateRequirementDto, @By() by: Performer) {
    return new ApiResult(await this.requirements.update(tenant, id, body, by), 'Requirement updated');
  }
}
