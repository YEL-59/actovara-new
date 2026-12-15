import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_ADMIN, ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UpdateNotificationSettingsDto, UpdateOrganisationDto } from './settings.dto';
import { SettingsService } from './settings.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Roles(...ORG_USERS)
  @Get('organisation')
  organisation(@Tenant() tenant: TenantContext) {
    return this.settings.organisation(tenant);
  }

  @Roles(...ORG_ADMIN)
  @Patch('organisation')
  async updateOrganisation(@Tenant() tenant: TenantContext, @Body() body: UpdateOrganisationDto, @By() by: Performer) {
    return new ApiResult(await this.settings.updateOrganisation(tenant, body, by), 'Organisation saved');
  }

  @Roles(...ORG_USERS)
  @Get('notifications')
  notifications(@Tenant() tenant: TenantContext) {
    return this.settings.notificationSettings(tenant);
  }

  @Roles(...ORG_ADMIN)
  @Patch('notifications')
  async updateNotifications(@Tenant() tenant: TenantContext, @Body() body: UpdateNotificationSettingsDto, @By() by: Performer) {
    return new ApiResult(await this.settings.updateNotificationSettings(tenant, body, by), 'Reminder settings saved');
  }
}
