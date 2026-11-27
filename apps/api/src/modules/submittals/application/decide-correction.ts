import type {
  Correction,
  ResolveCorrection,
  WithdrawCorrection,
} from '@innovo/contracts';
import {
  acceptExcel,
  keepCorrection,
  withdrawCorrection,
  type Correction as DomainCorrection,
  type CorrectionUpdate,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { overridesOf } from '../domain/correction-plan';
import { CorrectionNotFoundError, LogEditsDisabledError } from '../domain/errors';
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
  type CorrectionRecord,
  type CorrectionRepository,
  type LogLock,
  type RowRepository,
  type UnitOfWork,
} from './ports';
import { presentCorrection } from './present-correction';

interface Decision {
  readonly action: string;
  readonly change: 'WITHDRAWN' | 'RESOLVED';
  readonly rule: (c: DomainCorrection) => CorrectionUpdate;
  readonly note: string | null;
}

export interface DecideInput {
  readonly projectId: string;
  readonly correctionId: string;
  readonly userId: string;
}

/**
 * The Technical Manager's decisions on a correction: withdraw it, or decide a conflict (keep it / accept Excel). Each
 * writes the correction, the row's `overrides`, the computed columns and the audit entry in ONE transaction. The state
 * rules are @innovo/domain's (`withdrawCorrection`, `keepCorrection`, `acceptExcel`). Refused with 403
 * LOG_EDITS_DISABLED when `ALLOW_LOG_EDITS` is false.
 */
@Injectable()
export class CorrectionDecisions {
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

  withdraw(input: DecideInput, body: WithdrawCorrection): Promise<Correction> {
    return this.decide(input, {
      action: 'correction.withdrawn',
      change: 'WITHDRAWN',
      rule: withdrawCorrection,
      note: body.reason,
    });
  }

  resolve(input: DecideInput, body: ResolveCorrection): Promise<Correction> {
    const keep = body.decision === 'KEEP_CORRECTION';
    return this.decide(input, {
      action: keep ? 'correction.kept' : 'correction.excel-accepted',
      change: 'RESOLVED',
      rule: keep ? keepCorrection : acceptExcel,
      note: body.reason ?? null,
    });
  }

  private async decide(input: DecideInput, decision: Decision): Promise<Correction> {
    if (!this.config.allowLogEdits) throw new LogEditsDisabledError();
    const record = await this.uow.run(() => this.write(input, decision));
    await this.bus.publish(CorrectionApplied, {
      projectId: input.projectId,
      submittalRowId: record.submittalId,
      correctionId: record.correction.id,
      field: record.correction.field,
      change: decision.change,
    });
    return presentCorrection(record);
  }

  /** The correction as it is once this transaction holds the sync lock of its log (ADR-0012, risk R-DB1 (database testing C1/C2)): read, lock, read again. */
  private async locked(projectId: string, correctionId: string): Promise<CorrectionRecord> {
    const found = await this.corrections.find(projectId, correctionId);
    if (found === null) throw new CorrectionNotFoundError(correctionId);
    await holdLogForCorrection(this.lock, projectId, found.identity.logType);
    const stored = await this.corrections.find(projectId, correctionId);
    if (stored === null) throw new CorrectionNotFoundError(correctionId);
    return stored;
  }

  private async write(input: DecideInput, decision: Decision): Promise<CorrectionRecord> {
    const { projectId, userId } = input;
    const stored = await this.locked(projectId, input.correctionId);
    const next = decision.rule(stored.correction).correction;
    const done = next.status === 'RESOLVED' || next.status === 'WITHDRAWN';
    await this.corrections.save({
      correction: next,
      resolutionReason: decision.note,
      resolvedById: done ? userId : null,
      resolvedAt: done ? this.clock.now().toISOString() : null,
    });
    const open = await this.corrections.inEffectForRow(stored.submittalId);
    await this.rows.setOverrides(stored.submittalId, overridesOf(open));
    await this.refresher.forRef(projectId, stored.identity.logType, stored.identity.submittalRef);
    await this.audit.append([
      auditOf(decision.action, projectId, userId, {
        before: stored.correction,
        after: next,
        reason: decision.note,
      }),
    ]);
    const saved = await this.corrections.find(projectId, input.correctionId);
    if (saved === null) throw new CorrectionNotFoundError(input.correctionId);
    return saved;
  }
}
