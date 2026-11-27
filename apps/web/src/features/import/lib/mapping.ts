import type { DetectedHeader, DetectedSheet, LegacyFieldInfo } from '@innovo/contracts';

/** field -> chosen header text; '' when the field is not mapped. A mapping names headers, not columns (it survives inserted columns). */
export type Choices = Record<string, string>;

/** The importer's proposal for one sheet as the starting point of the selects. */
export function initialChoices(fields: readonly LegacyFieldInfo[], sheet: DetectedSheet): Choices {
  return Object.fromEntries(fields.map((f) => [f.field, sheet.proposed[f.field] ?? '']));
}

/** Required fields without a header. */
export const missingRequired = (fields: readonly LegacyFieldInfo[], choices: Choices): Set<string> =>
  new Set(fields.filter((f) => f.required && !choices[f.field]).map((f) => f.field));

/** Headers chosen for more than one field (a header can feed one field only). */
export function duplicateFields(choices: Choices): Set<string> {
  const byHeader = new Map<string, string[]>();
  for (const [field, header] of Object.entries(choices)) {
    if (header) byHeader.set(header, [...(byHeader.get(header) ?? []), field]);
  }
  return new Set([...byHeader.values()].filter((fields) => fields.length > 1).flat());
}

export const toColumns = (choices: Choices): Record<string, string> =>
  Object.fromEntries(Object.entries(choices).filter(([, header]) => header !== ''));

export const headerLabel = (h: DetectedHeader): string => `${h.letter}: ${h.header || '(empty)'}`;

/** Letter of the column holding the header, for the summary. */
export const letterOf = (sheet: DetectedSheet, header: string): string =>
  sheet.headers.find((h) => h.header === header)?.letter ?? '';
