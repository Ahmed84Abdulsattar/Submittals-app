import type { RowWarning } from '@innovo/domain';

/** The warnings of an import counted by code, for the summary of the file. */
export function countByCode(warnings: readonly RowWarning[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const w of warnings) counts[w.code] = (counts[w.code] ?? 0) + 1;
  return counts;
}
