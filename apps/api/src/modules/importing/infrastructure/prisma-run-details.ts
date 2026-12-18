import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { RunDetails } from '../application/prune-run-details.use-case';

@Injectable()
export class PrismaRunDetails implements RunDetails {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async deleteOfReplacedFiles(before: Date): Promise<number> {
    const db = this.tx.current();
    const where = { syncRun: { finishedAt: { lt: before }, file: { status: { in: ['SUPERSEDED' as const, 'REJECTED' as const] } } } };
    const warnings = await db.rowWarning.deleteMany({ where });
    const skipped = await db.skippedRow.deleteMany({ where });
    return warnings.count + skipped.count;
  }
}
