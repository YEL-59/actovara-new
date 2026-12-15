import { Controller, Get, Module, Query } from '@nestjs/common';
import { IsUUID } from 'class-validator';
import type { DbContext } from '../../database/db-context';
import { ActionsModule } from '../actions/actions.module';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { optional } from '../organisations/settings.dto';
import { PropertiesModule } from '../properties/properties.module';
import { DashboardService } from './dashboard.service';

export class DashboardQueryDto {
  @optional() @IsUUID()
  propertyId?: string;
}

@Roles(...ORG_USERS)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  get(@Tenant() tenant: Extract<DbContext, { scope: 'tenant' }>, @Query() query: DashboardQueryDto) {
    return this.dashboard.get(tenant, query.propertyId);
  }
}

@Module({
  imports: [ActionsModule, PropertiesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
