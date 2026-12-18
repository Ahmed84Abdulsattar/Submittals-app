import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, logVersionsOf, onlyUuids } from '../../../database';
import type { LogVersionReader, LogVersions } from '../application/ports';

/** `log_versions` (ADR-0020): kept by triggers on `submittal_rows` and `corrections`. */
@Injectable()
export class PgLogVersionReader implements LogVersionReader {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async versionsOf(projectIds: readonly string[]): Promise<LogVersions> {
    const rows = await logVersionsOf(this.tx.current(), onlyUuids(projectIds));
    return new Map(rows.map((r) => [`${r.projectId}:${r.logType}`, r.version] as const));
  }
}
