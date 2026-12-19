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
      useFactory: (config: ConfigService<Env, true>) => {
        const host = config.get('SMTP_HOST', { infer: true });
        const smtp = host
          ? {
              host,
              port: config.get('SMTP_PORT', { infer: true }),
              secure: config.get('SMTP_SECURE', { infer: true }),
              user: config.get('SMTP_USER', { infer: true }),
              password: config.get('SMTP_PASSWORD', { infer: true }),
              from: config.get('SMTP_FROM', { infer: true }) ?? '',
            }
          : undefined;
        return createTransport({ nodeEnv: config.get('NODE_ENV', { infer: true }), smtp });
      },
    },
    EmailService,
  ],
  exports: [EmailService, EMAIL_TRANSPORT],
})
export class EmailModule {}
