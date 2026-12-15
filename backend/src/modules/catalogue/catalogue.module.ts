import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ComplianceTypesController } from './compliance-types.controller';
import { ComplianceTypesService } from './compliance-types.service';
import { RequirementsController } from './requirements.controller';
import { RequirementsService } from './requirements.service';

@Module({
  imports: [AuthModule],
  controllers: [ComplianceTypesController, RequirementsController],
  providers: [ComplianceTypesService, RequirementsService],
})
export class CatalogueModule {}
