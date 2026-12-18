import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';

const DEFAULT_RETENTION_DAYS = 60;

@Injectable()
export class AuditRetentionScheduler {
  private readonly logger = new Logger(AuditRetentionScheduler.name);
  private readonly retentionDays: number;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.retentionDays = Number(config.get('AUDIT_LOG_RETENTION_DAYS', DEFAULT_RETENTION_DAYS)) || DEFAULT_RETENTION_DAYS;
  }

  // Los audit_logs guardan IP y navegador: se borran pasado el plazo declarado en /privacidad.
  @Cron('0 30 4 * * *')
  async purgeOldLogs(): Promise<number> {
    const cutoff = new Date(Date.now() - this.retentionDays * 24 * 60 * 60 * 1000);
    try {
      const { count } = await this.prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
      this.logger.log(`Audit logs anteriores a ${cutoff.toISOString()} eliminados: ${count}`);
      return count;
    } catch (err) {
      this.logger.error(`Purga de audit logs falló: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }
}
