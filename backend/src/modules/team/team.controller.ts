import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { AuthContext, By, CurrentAuth } from '../auth/auth-context';
import { ORG_ADMIN, ORG_USERS, Roles, Tenant } from '../auth/roles';
import { NOT_ALLOWED } from '../auth/roles.guard';
import { InviteDto, TeamQueryDto, UpdateMemberDto } from './team.dto';
import { TeamService } from './team.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const UserId = () => Param('userId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Team member not found') }));

@Controller('team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  /** The full team is for Org Admins; `?status=active` is the picker every organisation user needs. */
  @Roles(...ORG_USERS)
  @Get()
  list(@Tenant() tenant: TenantContext, @CurrentAuth() auth: AuthContext, @Query() query: TeamQueryDto) {
    if (query.status === 'active') return this.team.assignees(tenant);
    if (auth.role !== 'org_admin') throw new ForbiddenException(NOT_ALLOWED);
    return this.team.list(tenant);
  }

  @Roles(...ORG_ADMIN)
  @Post('invite')
  async invite(@Tenant() tenant: TenantContext, @Body() body: InviteDto, @By() by: Performer) {
    const user = await this.team.invite(tenant, body, by);
    return new ApiResult(user, `Invitation sent to ${user.email}`);
  }

  @Roles(...ORG_ADMIN)
  @Post(':userId/resend-invite')
  @HttpCode(200)
  async resend(@Tenant() tenant: TenantContext, @UserId() userId: string, @By() by: Performer) {
    const user = await this.team.resendInvite(tenant, userId, by);
    return new ApiResult(user, `Invitation sent to ${user.email}`);
  }

  @Roles(...ORG_ADMIN)
  @Patch(':userId')
  async update(@Tenant() tenant: TenantContext, @UserId() userId: string, @Body() body: UpdateMemberDto, @By() by: Performer) {
    return new ApiResult(await this.team.update(tenant, userId, body, by), 'Team member updated');
  }
}
