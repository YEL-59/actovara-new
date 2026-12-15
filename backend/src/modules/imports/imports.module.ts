import { Body, Controller, Get, HttpCode, HttpStatus, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApiResult } from '../../common/api-result';
import type { DbContext } from '../../database/db-context';
import type { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { ORG_USERS, Roles, Tenant } from '../auth/roles';
import { optional, trim } from '../organisations/settings.dto';
import { DATE_FORMATS, DateFormat, ImportKind } from './csv';
import { ImportsService } from './imports.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const KINDS: ImportKind[] = ['properties', 'certificates'];
export const MAX_CSV_CHARS = 2 * 1024 * 1024;

export class PreviewImportDto {
  /** Sent by the frontend as well as in the address; the address decides. */
  @optional() @IsIn(KINDS)
  type?: ImportKind;

  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Choose a file.' }) @MaxLength(200)
  fileName!: string;

  @IsString() @IsNotEmpty({ message: 'The file is empty.' }) @MaxLength(MAX_CSV_CHARS, { message: 'The file is larger than 2 MB.' })
  csvText!: string;

  @IsIn(DATE_FORMATS, { message: 'Choose a date format.' })
  dateFormat!: DateFormat;

  @optional() @IsObject()
  mapping?: Record<string, string>;
}

export class CommitImportDto {
  @IsUUID(undefined, { message: 'Upload the file again.' })
  importId!: string;

  @optional() @IsBoolean()
  skipDuplicates?: boolean;
}

export class ImportListQueryDto {
  @optional() @IsIn(KINDS)
  importType?: ImportKind;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page?: number;

  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

function kindOf(value: string): ImportKind {
  if (!KINDS.includes(value as ImportKind)) throw new NotFoundException('Unknown import type');
  return value as ImportKind;
}

@Roles(...ORG_USERS)
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get()
  async list(@Tenant() tenant: TenantContext, @Query() query: ImportListQueryDto) {
    const { items, meta } = await this.imports.list(tenant, query);
    return new ApiResult(items, 'OK', meta);
  }

  @Post(':type/preview')
  @HttpCode(HttpStatus.OK)
  preview(@Tenant() tenant: TenantContext, @Param('type') type: string, @Body() body: PreviewImportDto, @By() by: Performer) {
    return this.imports.preview(tenant, kindOf(type), body, by);
  }

  @Post(':type/commit')
  async commit(@Tenant() tenant: TenantContext, @Param('type') type: string, @Body() body: CommitImportDto, @By() by: Performer) {
    kindOf(type);
    const result = await this.imports.commit(tenant, body.importId, body.skipDuplicates !== false, by);
    return new ApiResult(result, `Imported ${result.importedCount} row${result.importedCount === 1 ? '' : 's'}`);
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
