import { AuditRetentionScheduler } from './audit-retention.scheduler';

describe('AuditRetentionScheduler', () => {
  const prisma = { auditLog: { deleteMany: jest.fn() } };
  const config = (days?: string) => ({ get: (_k: string, def: unknown) => days ?? def });

  beforeEach(() => jest.resetAllMocks());

  it('borra los logs más antiguos que el plazo (60 días por defecto)', async () => {
    prisma.auditLog.deleteMany.mockResolvedValue({ count: 3 });
    const now = Date.now();
    const count = await new AuditRetentionScheduler(prisma as never, config() as never).purgeOldLogs();

    expect(count).toBe(3);
    const cutoff: Date = prisma.auditLog.deleteMany.mock.calls[0][0].where.createdAt.lt;
    const days = (now - cutoff.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(60);
  });

  it('respeta AUDIT_LOG_RETENTION_DAYS', async () => {
    prisma.auditLog.deleteMany.mockResolvedValue({ count: 0 });
    await new AuditRetentionScheduler(prisma as never, config('30') as never).purgeOldLogs();
    const cutoff: Date = prisma.auditLog.deleteMany.mock.calls[0][0].where.createdAt.lt;
    expect(Math.round((Date.now() - cutoff.getTime()) / 86_400_000)).toBe(30);
  });

  it('no revienta si falla la base', async () => {
    prisma.auditLog.deleteMany.mockRejectedValue(new Error('db down'));
    await expect(new AuditRetentionScheduler(prisma as never, config() as never).purgeOldLogs()).resolves.toBe(0);
  });
});
