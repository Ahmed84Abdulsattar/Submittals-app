import type { Project, Submittal } from '@innovo/contracts';
import { formatDate, type SelectOption } from '@innovo/ui';

/** The descriptive text of a row: the SD / AB title, or the MS material description. */
export function titleOf(row: Submittal): string {
  const title = row.logType === 'MS' ? row.materialDescription : row.title;
  return title ?? '-';
}

/** Plain values from the API; a missing one shows a dash. */
export function formatValue(value: string | number | null): string {
  return value === null || value === '' ? '-' : String(value);
}

/** A date of the log in the design-system format ("8 Sep 2026"); one not set shows a dash. */
export const dateOrDash = (iso: string | null): string => (iso === null ? '-' : formatDate(iso));

/** The status codes of the projects in view, once each (the first project's wording wins), as "Description (code)". */
export function statusOptions(projects: readonly Project[]): SelectOption[] {
  const seen = new Map<string, string>();
  for (const project of projects) {
    for (const s of project.settings.statusCodes) if (!seen.has(s.code)) seen.set(s.code, s.description);
  }
  return [...seen].map(([code, description]) => ({ value: code, label: `${description} (${code})` }));
}
