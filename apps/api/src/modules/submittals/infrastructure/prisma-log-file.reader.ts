import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { LogFileReader } from '../application/log-file.port';

/** The unified file in use (ACTIVE) of a project's log, as the KPIs' "file last saved" reads it (the oldest if several). */
@Injectable()
export class PrismaLogFileReader implements LogFileReader {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async lastSavedAt(projectId: string, logType: LogType): Promise<Date | null> {
    const file = await this.tx.current().sourceFile.findFirst({
      where: { projectId, logType, source: 'UNIFIED', status: 'ACTIVE' },
      orderBy: { lastModifiedAt: 'asc' },
      select: { lastModifiedAt: true },
    });
    return file?.lastModifiedAt ?? null;
  }
}
