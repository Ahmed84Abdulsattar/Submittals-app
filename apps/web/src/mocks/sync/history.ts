import { fieldChangesOf } from '@innovo/domain';
import type { StoredSubmittalChange } from '../stored';
import type { ApplyInput } from './apply';

/** The input columns this file changed in rows that were already stored (ADR-0024). */
export function changesOf({ env, plan }: ApplyInput, fileName: string): StoredSubmittalChange[] {
  return plan.changed.flatMap(({ record, existing }) =>
    fieldChangesOf(existing.data, record.data).map((change) => ({
      ...change,
      id: env.newId(),
      submittalId: existing.id,
      changedAt: env.nowIso,
      fileName,
    })),
  );
}
