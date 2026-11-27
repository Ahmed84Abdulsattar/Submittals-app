import { randomUUID } from 'node:crypto';
import type { Correction, CreateCorrection } from '@innovo/contracts';
import { isInEffect } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { overridesOf, planCorrection } from '../domain/correction-plan';
import {
  CorrectionNotFoundError,
  LogEditsDisabledError,
  SubmittalNotFoundError,
} from '../domain/errors';
import type { StoredRow } from '../domain/row-model';
import { auditOf } from './correction-audit';
import { holdLogForCorrection } from './correction-lock';
import { CorrectionApplied } from './events';
import { ReadModelRefresher } from './read-model-refresher';
import {
  AUDIT_TRAIL,
  CORRECTION_REPOSITORY,
  LOG_LOCK,
  ROW_REPOSITORY,
  UNIT_OF_WORK,
  type AuditTrail,
  type CorrectionRepository,
  type LogLock,
  type RowRepository,
  type UnitOfWork,
} from './ports';
import { presentCorrection } from './present-correction';

export interface CreateCorrectionInput {
  readonly projectId: string;
  readonly submittalId: string;
  readonly userId: string;
  readonly body: CreateCorrection;
}

/**
 * POST .../submittals/{id}/corrections (Technical Manager, ADR-0012): a field-level override on top of the Excel value.
 * The correction, the row's `overrides`, the computed columns and the audit entry are written in ONE transaction.
 * Refused with 403 LOG_EDITS_DISABLED when `ALLOW_LOG_EDITS` is false.
 */
@Injectable()
export class CreateCorrectionUseCase {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(ReadModelRefresher) private readonly refresher: ReadModelRefresher,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
  ) {}

  async execute(input: CreateCorrectionInput): Promise<Correction> {
    if (!this.config.allowLogEdits) throw new LogEditsDisabledError();
    const created = await this.uow.run(() => this.write(input));
    await this.bus.publish(CorrectionApplied, {
      projectId: input.projectId,
      submittalRowId: input.submittalId,
      correctionId: created.id,
      field: created.field,
      change: 'APPLIED',
    });
    return created;
  }

  /** The row as it is once this transaction holds the sync lock of its log (ADR-0012, risk R-DB1 (database testing C1/C2)): read, lock, read again. */
  private async lockedRow(projectId: string, submittalId: string): Promise<StoredRow> {
    const found = await this.rows.findById(projectId, submittalId);
    if (found === null) throw new SubmittalNotFoundError(submittalId);
    await holdLogForCorrection(this.lock, projectId, found.data.logType);
    const row = await this.rows.findById(projectId, submittalId);
    if (row === null) throw new SubmittalNotFoundError(submittalId);
    return row;
  }

  private async write(input: CreateCorrectionInput): Promise<Correction> {
    const { projectId, userId } = input;
    const row = await this.lockedRow(projectId, input.submittalId);
    const inEffect = await this.corrections.inEffectForRow(row.id);
    const nowIso = this.clock.now().toISOString();
    const plan = planCorrection({
      id: randomUUID(),
      row,
      inEffect,
      field: input.body.field,
      value: input.body.value,
      reason: input.body.reason,
      userId,
      nowIso,
    });
    // The open correction of the same field is closed first: one open correction per row + field (unique index).
    for (const old of plan.replaced) {
      const before = inEffect.find((c) => c.id === old.id) ?? null;
      await this.corrections.save({
        correction: old,
        resolutionReason: 'Replaced by a newer correction.',
        resolvedById: userId,
        resolvedAt: nowIso,
      });
      await this.audit.append([
        auditOf('correction.replaced', projectId, userId, { before, after: old, reason: 'Replaced by a newer correction.' }),
      ]);
    }
    await this.corrections.insert({ correction: plan.created, projectId, submittalId: row.id });
    const replacedIds = new Set(plan.replaced.map((c) => c.id));
    const open = [...inEffect.filter((c) => !replacedIds.has(c.id) && isInEffect(c)), plan.created];
    await this.rows.setOverrides(row.id, overridesOf(open));
    await this.refresher.forRef(projectId, row.data.logType, row.data.submittalRef);
    await this.audit.append([
      auditOf('correction.created', projectId, userId, { before: null, after: plan.created, reason: plan.created.reason }),
    ]);
    const stored = await this.corrections.find(projectId, plan.created.id);
    if (stored === null) throw new CorrectionNotFoundError(plan.created.id);
    return presentCorrection(stored);
  }
}
