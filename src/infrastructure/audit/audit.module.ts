import { Global, Module } from '@nestjs/common';
import { AuditLogService } from './audit-log.service';
import { AuditInterceptor } from './audit.interceptor';
import { AuditRetentionScheduler } from './audit-retention.scheduler';

@Global()
@Module({
  providers: [AuditLogService, AuditInterceptor, AuditRetentionScheduler],
  exports: [AuditLogService, AuditInterceptor],
})
export class AuditModule {}
