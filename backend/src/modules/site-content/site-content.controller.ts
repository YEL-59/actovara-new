import { BadRequestException, Body, Controller, Get, Header, HttpStatus, NotFoundException, Param, Patch, Post, Res, UseInterceptors, UploadedFile as Uploaded } from '@nestjs/common';
import type { Response } from 'express';
import { ApiResult } from '../../common/api-result';
import { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { Public } from '../auth/public.decorator';
import { PLATFORM_ADMIN, Roles } from '../auth/roles';
import { uploadInterceptor, UploadedFile } from '../files/upload';
import { validateUpload } from '../files/file-type';
import { LEGAL_SLUGS, LegalSlug, UpdateLegalPageDto, UpdateSiteDto } from './site-content.dto';
import { SiteContentService } from './site-content.service';

const PUBLIC_CACHE = 'public, max-age=300';
const LOGO_TYPES = ['image/png', 'image/webp'] as const;

/** Anyone may read the public website content. Cached for five minutes so the site stays fast. */
@Public()
@Controller('public/site')
export class PublicSiteController {
  constructor(private readonly content: SiteContentService) {}

  @Get()
  @Header('Cache-Control', PUBLIC_CACHE)
  async get() {
    return this.content.getPublic();
  }

  @Get('logo')
  async logo(@Res() res: Response): Promise<void> {
    const logo = await this.content.getLogo();
    if (!logo) throw new NotFoundException('No logo is set.');
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(logo.mimeType).send(logo.bytes);
  }
}

/** Only the platform admin edits the website content. */
@Roles(...PLATFORM_ADMIN)
@Controller('admin/site')
export class AdminSiteController {
  constructor(private readonly content: SiteContentService) {}

  @Get()
  async get() {
    return new ApiResult(await this.content.getAdmin());
  }

  @Patch()
  async update(@Body() body: UpdateSiteDto, @By() by: Performer) {
    return new ApiResult(await this.content.updateSite(body, by), 'Website content saved');
  }

  @Post('logo')
  @UseInterceptors(uploadInterceptor('photo'))
  async uploadLogo(@Uploaded() file: UploadedFile | undefined, @By() by: Performer) {
    if (!file) throw new BadRequestException({ message: 'Choose a logo to upload.', errorSources: [{ path: 'file', message: 'Choose a logo to upload.' }] });
    const checked = validateUpload({ buffer: file.buffer, originalName: file.originalname }, 'photo');
    if (!(LOGO_TYPES as readonly string[]).includes(checked.mimeType)) {
      const message = 'Upload a PNG or WebP logo.';
      throw new BadRequestException({ message, errorSources: [{ path: 'file', message }] });
    }
    return new ApiResult(await this.content.setLogo(file.buffer, checked.mimeType, by), 'Logo saved');
  }

  @Patch('legal-pages/:slug')
  async updateLegalPage(@Param('slug') slug: string, @Body() body: UpdateLegalPageDto, @By() by: Performer) {
    if (!(LEGAL_SLUGS as readonly string[]).includes(slug)) {
      throw new NotFoundException({ message: 'Page not found.', errorSources: [], statusCode: HttpStatus.NOT_FOUND });
    }
    return new ApiResult(await this.content.updateLegalPage(slug as LegalSlug, body, by), 'Page saved');
  }
}
