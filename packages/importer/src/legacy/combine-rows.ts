import { combineDrawingRows, refKeyOf, type RowWarning, type SubmittalRowData } from '@innovo/domain';
import type { LegacyProfile } from './legacy-types';

/** A source row (or a combined Shop Drawing record) with its warnings. */
export interface LegacyRow {
  readonly data: SubmittalRowData;
  readonly warnings: RowWarning[];
}

export const recordKey = (d: SubmittalRowData): string => `${refKeyOf(d.submittalRef)}|${d.rev}`;

/** Shop Drawing rows (one per drawing) become one record per Ref + Rev (Q11); material rows stay 1:1. */
export function toRecords(profile: LegacyProfile, rows: readonly LegacyRow[]): LegacyRow[] {
  if (profile.logType === 'MS') return [...rows];
  const combined = combineDrawingRows(rows.map((r) => r.data));
  const own = new Map<string, RowWarning[]>();
  for (const r of rows) own.set(recordKey(r.data), [...(own.get(recordKey(r.data)) ?? []), ...r.warnings]);
  const mixed = new Map<string, RowWarning[]>();
  for (const w of combined.warnings) mixed.set(`${w.row}`, [...(mixed.get(`${w.row}`) ?? []), w]);
  return combined.rows.map((data) => ({ data, warnings: [...(own.get(recordKey(data)) ?? []), ...(mixed.get(`${data.sourceRow}`) ?? [])] }));
}
