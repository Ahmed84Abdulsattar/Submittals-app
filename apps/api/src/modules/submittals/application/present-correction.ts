import type { Correction } from '@innovo/contracts';
import type { CorrectionRecord } from './ports';

/** The correction as the API shows it: the audit record (who, when, Excel value, corrected value, reason, state). */
export function presentCorrection(record: CorrectionRecord): Correction {
  const c = record.correction;
  return {
    id: c.id,
    projectId: record.projectId,
    submittalId: record.submittalId,
    rowIdentity: {
      logType: record.identity.logType,
      submittalRef: record.identity.submittalRef,
      rev: record.identity.rev,
    },
    sheet: record.sheet,
    rowNumber: record.rowNumber,
    field: c.field,
    excelValue: c.excelValue,
    correctedValue: c.correctedValue,
    reason: c.reason,
    status: c.status,
    resolution: c.resolution,
    conflictExcelValue: c.conflictExcelValue,
    resolutionReason: record.resolutionReason,
    createdBy: { id: record.createdBy.id, name: record.createdBy.name },
    createdAt: c.correctedAt,
    resolvedBy: record.resolvedBy === null ? null : { ...record.resolvedBy },
    resolvedAt: record.resolvedAt,
  };
}
