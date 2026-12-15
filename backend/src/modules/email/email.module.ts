import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { EmailService } from './email.service';
import { createTransport, EMAIL_TRANSPORT } from './transport';

@Global()
@Module({
  providers: [
    {
      provide: EMAIL_TRANSPORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => createTransport(config.get('NODE_ENV', { infer: true })),
    },
    EmailService,
  ],
  exports: [EmailService, EMAIL_TRANSPORT],
})
export class EmailModule {}
