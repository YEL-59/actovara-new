import { Body, Controller, Get, HttpCode, HttpStatus, Module, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import { EmailStatus, NotificationType } from '../../generated/prisma/client';
import type { Performer } from '../audit/audit.service';
import { requestInfo } from '../audit/request-info';
import { By } from '../auth/auth-context';
import { AuthModule } from '../auth/auth.module';
import { Public } from '../auth/public.decorator';
import { RateLimit } from '../auth/rate-limit';
import { ORG_ADMIN, ORG_USERS, Roles, Tenant } from '../auth/roles';
import { optional } from '../organisations/settings.dto';
import { InboxController, InboxService } from './inbox';
import { Notifier } from './notifier';
import { NotificationsService } from './notifications.service';
import { ReminderService } from './reminder.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export class UpdatePreferencesDto {
  @optional() @IsArray() @ArrayMaxSize(20) @IsInt({ each: true }) @Min(0, { each: true }) @Max(365, { each: true })
  thresholds?: number[];

  @optional() @IsBoolean()
  overdueActions?: boolean;

  @optional() @IsBoolean()
  unsubscribed?: boolean;
}

export class NotificationLogQueryDto {
  @optional() @IsIn(Object.values(NotificationType))
  type?: NotificationType;

  @optional() @IsIn(Object.values(EmailStatus))
  status?: EmailStatus;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

@Roles(...ORG_USERS)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('preferences')
  preferences(@Tenant() tenant: TenantContext, @By() by: Performer) {
    return this.notifications.preferences(tenant, by.userId);
  }

  @Patch('preferences')
  async update(@Tenant() tenant: TenantContext, @Body() body: UpdatePreferencesDto, @By() by: Performer) {
    return new ApiResult(await this.notifications.updatePreferences(tenant, body, by), 'Preferences saved');
  }

  @Get('log')
  @Roles(...ORG_ADMIN)
  async log(@Tenant() tenant: TenantContext, @Query() query: NotificationLogQueryDto) {
    const { items, meta } = await this.notifications.log(tenant, query);
    return new ApiResult(items, 'OK', meta);
  }
}

@Public()
@Controller('public/unsubscribe')
export class UnsubscribeController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post(':token')
  @HttpCode(HttpStatus.OK)
  @RateLimit(30)
  async unsubscribe(@Param('token') token: string, @Req() req: Request) {
    await this.notifications.unsubscribe(token, requestInfo(req));
    return new ApiResult(null, 'You will no longer receive reminder emails.');
  }
}

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, UnsubscribeController, InboxController],
  providers: [NotificationsService, Notifier, ReminderService, InboxService],
  exports: [Notifier, ReminderService],
})
export class NotificationsModule {}
