import { randomBytes } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { FILE_STORAGE_ROOT, LocalFileStorage } from './file-storage';
import { FilesController } from './files.controller';
import { FILE_SIGNING_SECRET, FilesService } from './files.service';
import { createMalwareScanner, MALWARE_SCANNER } from './scanner';

@Global()
@Module({
  controllers: [FilesController],
  providers: [
    {
      provide: FILE_STORAGE_ROOT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => config.get('FILE_STORAGE_DIR', { infer: true }),
    },
    {
      provide: FILE_SIGNING_SECRET,
      inject: [ConfigService],
      // In staging/production env.ts requires FILE_SIGNING_SECRET; dev/test falls back to a process-local random key.
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('FILE_SIGNING_SECRET', { infer: true }) ?? randomBytes(32).toString('hex'),
    },
    {
      provide: MALWARE_SCANNER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createMalwareScanner({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          CLAMD_HOST: config.get('CLAMD_HOST', { infer: true }),
          CLAMD_PORT: config.get('CLAMD_PORT', { infer: true }),
          CLAMD_SOCKET: config.get('CLAMD_SOCKET', { infer: true }),
          CLAMD_TIMEOUT_MS: config.get('CLAMD_TIMEOUT_MS', { infer: true }),
        }),
    },
    LocalFileStorage,
    FilesService,
  ],
  exports: [FilesService, LocalFileStorage, MALWARE_SCANNER, FILE_SIGNING_SECRET],
})
export class FilesModule {}
