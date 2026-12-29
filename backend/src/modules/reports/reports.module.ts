import { Body, Controller, Get, HttpStatus, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { optional, trim } from '../organisations/settings.dto';
import { ReportsService } from './reports.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export class GenerateReportDto {
  @IsUUID(undefined, { message: 'Choose a property.' })
  propertyId!: string;
}

export class ReportListQueryDto {
  @optional() @IsUUID()
  propertyId?: string;

  @optional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;
}

const ReportId = () =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Report not found') }));

@Roles(...ORG_USERS)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  list(@Tenant() tenant: TenantContext, @Query() query: ReportListQueryDto) {
    return this.reports.list(tenant, query);
  }

  @Get(':id')
  get(@Tenant() tenant: TenantContext, @ReportId() id: string) {
    return this.reports.get(tenant, id);
  }

  @Post()
  async generate(@Tenant() tenant: TenantContext, @Body() body: GenerateReportDto, @By() by: Performer) {
    return new ApiResult(await this.reports.generate(tenant, body.propertyId, by), 'Report generated');
  }

  /** Portfolio summary of every active property. Returns a signed download link. */
  @Post('portfolio')
  async portfolio(@Tenant() tenant: TenantContext, @By() by: Performer) {
    return new ApiResult(await this.reports.generatePortfolio(tenant, by), 'Portfolio summary generated');
  }

  @Get(':id/file')
  file(@Tenant() tenant: TenantContext, @ReportId() id: string, @By() by: Performer) {
    return this.reports.fileUrl(tenant, id, by);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
