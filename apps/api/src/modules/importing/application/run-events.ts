import { Inject, Injectable } from '@nestjs/common';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { LogSynced, SyncFailed, SyncHeld } from './events';
import type { RunWrite } from './ports';

/** Publishes the outcome of a committed run (ADR-0014: after the transaction, so a rollback announces nothing). */
@Injectable()
export class RunEvents {
  constructor(@Inject(EVENT_BUS) private readonly bus: EventBus) {}

  async announce(run: RunWrite): Promise<void> {
    if (run.dryRun) return;
    if (run.status === 'SUCCEEDED' || run.status === 'SUCCEEDED_WITH_WARNINGS') return this.synced(run);
    if (run.status === 'NEEDS_CONFIRMATION') return this.held(run);
    if (run.status === 'REJECTED' || run.status === 'FAILED') return this.failed(run);
  }

  private async synced(run: RunWrite): Promise<void> {
    if (run.projectId === null) return;
    await this.bus.publish(LogSynced, {
      syncRunId: run.id,
      projectId: run.projectId,
      logType: run.logType,
      sourceFileRef: run.fileId,
      rowsAdded: run.counts.new,
      rowsChanged: run.counts.changed,
      rowsRemoved: run.counts.removed,
      warnings: run.counts.warnings,
      correctionsResolved: run.counts.correctionsResolved,
      correctionsInConflict: run.counts.correctionsInConflict,
    });
  }

  private async held(run: RunWrite): Promise<void> {
    if (run.projectId === null) return;
    for (const hold of run.holds) {
      await this.bus.publish(SyncHeld, { syncRunId: run.id, projectId: run.projectId, logType: run.logType, hold: hold.code });
    }
  }

  private failed(run: RunWrite): Promise<void> {
    return this.bus.publish(SyncFailed, {
      syncRunId: run.id,
      projectId: run.projectId,
      logType: run.logType,
      sourceFileRef: run.fileId,
      reason: run.rejectReason?.code ?? 'INTERNAL',
    });
  }
}
