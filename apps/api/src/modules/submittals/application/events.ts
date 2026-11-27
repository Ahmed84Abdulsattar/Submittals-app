import { defineEvent } from '../../../platform/events';

/**
 * Published events of `submittals` (ADR-0012, ADR-0014). Owner: backend-engineer (be-submittals). Payloads may
 * gain fields (additive); renaming or removing a field needs the architect's approval.
 */

/** A Technical Manager correction became effective, was withdrawn or resolved: KPIs must be refreshed. */
export type CorrectionAppliedPayload = {
  readonly projectId: string;
  readonly submittalRowId: string;
  readonly correctionId: string;
  readonly field: string;
  readonly change: 'APPLIED' | 'WITHDRAWN' | 'RESOLVED';
};

/** A sync changed a corrected field to another value: the Technical Manager must decide. */
export type CorrectionConflictRaisedPayload = {
  readonly projectId: string;
  readonly submittalRowId: string;
  readonly correctionId: string;
  readonly field: string;
  readonly syncRunId: string;
};

export const CorrectionApplied = defineEvent<CorrectionAppliedPayload>('submittals.CorrectionApplied');
export const CorrectionConflictRaised = defineEvent<CorrectionConflictRaisedPayload>(
  'submittals.CorrectionConflictRaised',
);
