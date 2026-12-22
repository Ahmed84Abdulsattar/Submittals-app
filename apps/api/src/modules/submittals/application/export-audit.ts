import { Inject, Injectable } from '@nestjs/common';
import { actorContext } from '../../../platform/actor-context';
import { AUDIT_TRAIL, type AuditRecord, type AuditTrail } from '../../../platform/persistence';

/**
 * What was exported: the register, the corrections, or a closed month (one log or the whole month report). Lives in
 * submittals because the exports are its vocabulary; reporting uses it through the module's index.ts.
 */
export type ExportKind = 'register' | 'corrections' | 'month-report';

/** One produced export file of one project (exports are per project, ADR-0031). */
export interface ExportFact {
  readonly kind: ExportKind;
  readonly format: 'xlsx' | 'pdf';
  readonly projectId: string;
  /** Null when the export covers every log. */
  readonly logType: string | null;
  /** The exported period as the file names it, e.g. `2026-11`, `2026-09_to_2026-11` or `all`. */
  readonly period: string;
  readonly fileName: string;
}

/** The `export.created` audit entry of an export, made by `actorId` (null for the system). */
export function exportCreated(fact: ExportFact, actorId: string | null): AuditRecord {
  const { kind, format, projectId, logType, period, fileName } = fact;
  return {
    action: 'export.created',
    entityType: 'project',
    entityId: projectId,
    projectId,
    actorId,
    after: { kind, format, logType, period, fileName },
  };
}

/** Records every produced export with the user of the request (read access to the data leaves a trace too). */
@Injectable()
export class ExportAudit {
  constructor(@Inject(AUDIT_TRAIL) private readonly trail: AuditTrail) {}

  record(fact: ExportFact): Promise<void> {
    const actor = actorContext.current();
    const actorId = actor.kind === 'user' || actor.kind === 'system' ? actor.userId : null;
    return this.trail.record(exportCreated(fact, actorId));
  }
}
