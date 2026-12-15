import { Controller, Get, HttpStatus, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator';
import { RateLimit } from '../auth/rate-limit';
import { contentDispositionHeader } from './file-type';
import { FilesService } from './files.service';

@Public()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @RateLimit(60)
  @Get(':signedToken')
  async download(@Param('signedToken') signedToken: string, @Res() res: Response): Promise<void> {
    const { file, bytes, disposition } = await this.files.downloadBySignedToken(signedToken);
    res
      .status(HttpStatus.OK)
      .setHeader('Content-Type', file.mimeType)
      .setHeader('Content-Length', String(bytes.length))
      .setHeader('Content-Disposition', contentDispositionHeader(disposition, file.name))
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Referrer-Policy', 'no-referrer')
      .setHeader('Cache-Control', 'no-store')
      .setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
      .send(bytes);
  }
}
