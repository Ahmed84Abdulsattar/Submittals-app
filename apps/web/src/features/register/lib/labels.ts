import type { Project, Submittal } from '@innovo/contracts';
import type { SelectOption } from '@innovo/ui';
import { registerMessages } from '../messages';

/** The descriptive text of a row: the SD / AB title, or the MS material description. */
export function titleOf(row: Submittal): string {
  const title = row.logType === 'MS' ? row.materialDescription : row.title;
  return title ?? '-';
}

/** "2026-09-08" to "8 Sep 2026" (no leading zero, as everywhere in the app). Fixed month names, whatever the locale. */
export function formatDate(iso: string | null): string {
  if (iso === null) return '-';
  const [year, month, day] = iso.split('-');
  const name = registerMessages.monthNames[Number(month) - 1];
  return name && day && year ? `${Number(day)} ${name} ${year}` : iso;
}

/** "2026-05-25" to "25 May": the short date of a table cell (the full date is in its tooltip). */
export function formatShortDate(iso: string): string {
  const [, month, day] = iso.split('-');
  const name = registerMessages.monthNames[Number(month) - 1];
  return name && day ? `${Number(day)} ${name}` : iso;
}

/** Plain values from the API; a missing one shows a dash. */
export function formatValue(value: string | number | null): string {
  return value === null || value === '' ? '-' : String(value);
}

/** Options as they are: the values present in the project's data. */
export function valueOptions(values: readonly string[] | undefined): SelectOption[] {
  return (values ?? []).map((value) => ({ value, label: value }));
}

/** The status codes of the projects in view, once each (the first project's wording wins), as "Description (code)". */
export function statusOptions(projects: readonly Project[]): SelectOption[] {
  const seen = new Map<string, string>();
  for (const project of projects) {
    for (const s of project.settings.statusCodes) if (!seen.has(s.code)) seen.set(s.code, s.description);
  }
  return [...seen].map(([code, description]) => ({ value: code, label: `${description} (${code})` }));
}

/**
 * An ISO timestamp as "1 Sep 2026, 14:05", in UTC (fixed zone, so the text is the same for every user and in tests).
 * The zone is said once per page or panel ("Times in UTC"), never per value (audit A15).
 */
export function formatDateTime(iso: string | null): string {
  if (iso === null) return '-';
  return `${formatDate(iso.slice(0, 10))}, ${iso.slice(11, 16)}`;
}
