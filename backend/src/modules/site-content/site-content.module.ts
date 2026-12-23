import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminSiteController, PublicSiteController } from './site-content.controller';
import { SiteContentService } from './site-content.service';

@Module({
  imports: [AuthModule],
  controllers: [PublicSiteController, AdminSiteController],
  providers: [SiteContentService],
})
export class SiteContentModule {}
