import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { AdminContactController, PublicContactController } from './contact.controller';
import { ContactService } from './contact.service';

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [PublicContactController, AdminContactController],
  providers: [ContactService],
})
export class ContactModule {}
