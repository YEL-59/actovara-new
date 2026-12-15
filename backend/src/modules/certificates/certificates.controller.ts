import { Body, Controller, Get, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Post, Query, UploadedFile as Uploaded, UseInterceptors } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { UploadedFile, uploadInterceptor } from '../files/upload';
import { CertificateListQueryDto, CertificateSummaryQueryDto, UploadCertificateDto } from './certificates.dto';
import { CertificatesService } from './certificates.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const CertificateId = () =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND, exceptionFactory: () => new NotFoundException('Certificate not found') }));

@Roles(...ORG_USERS)
@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get()
  async list(@Tenant() tenant: TenantContext, @Query() query: CertificateListQueryDto) {
    const { items, meta } = await this.certificates.list(tenant, query);
    return new ApiResult(items, 'OK', meta);
  }

  @Get('summary')
  summary(@Tenant() tenant: TenantContext, @Query() query: CertificateSummaryQueryDto) {
    return this.certificates.summary(tenant, query.propertyId);
  }

  @Get(':id/history')
  history(@Tenant() tenant: TenantContext, @CertificateId() id: string) {
    return this.certificates.history(tenant, id);
  }

  @Get(':id/file')
  file(@Tenant() tenant: TenantContext, @CertificateId() id: string, @By() by: Performer) {
    return this.certificates.fileUrl(tenant, id, by);
  }

  @Post()
  @UseInterceptors(uploadInterceptor('document'))
  async upload(@Tenant() tenant: TenantContext, @Body() body: UploadCertificateDto, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    const created = await this.certificates.upload(tenant, body, file, by);
    return new ApiResult(
      created,
      created.version > 1 ? `Version ${created.version} uploaded. The previous version is kept in the history.` : 'Certificate uploaded',
    );
  }
}
