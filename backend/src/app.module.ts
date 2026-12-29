import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { ErrorFilter } from './common/error.filter';
import { loggerParams } from './common/logging';
import { ResponseInterceptor } from './common/response.interceptor';
import { createValidationPipe } from './common/validation.pipe';
import { Env, validateEnv } from './config/env';
import { DatabaseModule } from './database/database.module';
import { ActionsModule } from './modules/actions/actions.module';
import { AuditEventsModule } from './modules/audit/audit-events.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogueModule } from './modules/catalogue/catalogue.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EmailModule } from './modules/email/email.module';
import { FilesModule } from './modules/files/files.module';
import { HealthModule } from './modules/health/health.module';
import { ImportsModule } from './modules/imports/imports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrganisationsModule } from './modules/organisations/organisations.module';
import { SiteContentModule } from './modules/site-content/site-content.module';
import { ContactModule } from './modules/contact/contact.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SharingModule } from './modules/sharing/sharing.module';
import { StatusModule } from './modules/status/status.module';
import { TeamModule } from './modules/team/team.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => loggerParams(config.get('LOG_LEVEL', { infer: true })),
    }),
    DatabaseModule,
    AuditModule,
    EmailModule,
    FilesModule,
    AuthModule,
    CatalogueModule,
    CertificatesModule,
    ActionsModule,
    DashboardModule,
    ReportsModule,
    SharingModule,
    AuditEventsModule,
    ImportsModule,
    NotificationsModule,
    HealthModule,
    OrganisationsModule,
    SiteContentModule,
    ContactModule,
    PropertiesModule,
    StatusModule,
    TeamModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
