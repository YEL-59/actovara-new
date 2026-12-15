import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ActionsController } from './actions.controller';
import { ActionsService } from './actions.service';
import { ExternalLinksController, PublicActionController } from './external-links.controller';
import { ExternalLinksService } from './external-links.service';
import { PublicActionService } from './public-action.service';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [ActionsController, ExternalLinksController, PublicActionController],
  providers: [ActionsService, ExternalLinksService, PublicActionService],
  exports: [ActionsService],
})
export class ActionsModule {}
