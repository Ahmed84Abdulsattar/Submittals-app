import { assignRowKeys, type RowWarning, type SubmittalRowData } from '@innovo/domain';

interface Keyed {
  readonly data: SubmittalRowData;
  readonly warnings: readonly RowWarning[];
}

/**
 * Upsert keys (ADR-0007 #7) and DUPLICATE_REF_REV: rows sharing Ref (case-insensitive) + Rev are all kept, told apart by
 * Date Submitted then row order inside the key; each gets the warning. Singletons keep the short key.
 */
export function withRowKeys<T extends Keyed>(records: readonly T[]): (T & { readonly rowKey: string })[] {
  const { keys, duplicates } = assignRowKeys(records.map((r) => r.data));
  const duplicated = new Set(duplicates);
  return records.map((record, i) => {
    const warnings = duplicated.has(i)
      ? [...record.warnings, {
          row: record.data.sourceRow, code: 'DUPLICATE_REF_REV' as const, field: 'submittalRef',
          message: `${record.data.submittalRef} Rev ${record.data.rev} appears more than once; each row is kept`,
        }]
      : record.warnings;
    return { ...record, warnings, rowKey: keys[i] ?? '' };
  });
}
