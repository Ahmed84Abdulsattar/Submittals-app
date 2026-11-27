import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER } from '../../../common';
import { Prisma, TransactionRunner, refreshKpiViews } from '../../../database';
import { STORAGE_PORT, type StoragePort } from '../../files';
import type { AfterDeletion, DeletionAudit, DeletionAuditEntry, PurgeTransaction } from '../application/ports';

/** A project with a few thousand rows and their app data; above the runner's 60 s default. */
const PURGE_TIMEOUT_MS = 120_000;

/** One transaction for the whole delete; append-only rows go through the purge functions (ADR-0010 A1, ADR-0019 A1). */
@Injectable()
export class PrismaPurgeTransaction implements PurgeTransaction {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(
      () => work(),
      { timeoutMs: PURGE_TIMEOUT_MS },
    );
  }
}

@Injectable()
export class PrismaDeletionAudit implements DeletionAudit {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async recordDeleted(entry: DeletionAuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: entry.projectId,
        actorId: entry.actorId,
        action: 'project.deleted',
        entityType: 'project',
        entityId: entry.projectId,
        after: JSON.parse(JSON.stringify(entry.after)) as Prisma.InputJsonObject,
      },
    });
  }
}

/** Stored bytes through files' StoragePort and the KPI views; failures are logged, never thrown (already committed). */
@Injectable()
export class StorageAfterDeletion implements AfterDeletion {
  constructor(
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(TransactionRunner) private readonly runner: TransactionRunner,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async removeStoredBytes(storageKeys: readonly string[]): Promise<void> {
    for (const key of new Set(storageKeys)) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn({ err: error, storageKey: key }, 'project delete: stored bytes not removed');
      }
    }
  }

  async refreshReadModels(): Promise<void> {
    try {
      await refreshKpiViews(this.runner.current());
    } catch (error) {
      this.logger.warn({ err: error }, 'project delete: KPI read models not refreshed');
    }
  }
}
