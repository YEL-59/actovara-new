import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/** The viewer endpoint is task 6.5. */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
