import type { Project, SubmittalListQuery } from '@innovo/contracts';
import type { FilterChip } from '@innovo/ui';
import { registerMessages } from '../messages';
import { ALL_REVISIONS, type FilterPatch, TOGGLE_KEYS, revisionSelectValue } from './filters';

const labels = registerMessages.toolbar;
const OVERDUE_AGE = 'overdueAge';

const revisionText: Record<string, string> = {
  S: labels.revisionSuperseded,
  X: labels.revisionTerminated,
  [ALL_REVISIONS]: labels.revisionAll,
};

const toggleLabels: Record<(typeof TOGGLE_KEYS)[number], string> = {
  overdue: labels.overdue,
  lateVsPlan: labels.lateVsPlan,
  rejectedTwice: labels.rejectedTwice,
  includeRetired: labels.includeRetired,
  includeRemoved: labels.includeRemoved,
};

function statusText(code: string, projects: readonly Project[]): string {
  const found = projects.flatMap((p) => p.settings.statusCodes).find((s) => s.code === code);
  return found ? `${found.description} (${code})` : code;
}

/** The register's own active filters as chips, and how many of them sit behind "Filters (n)" (search does not). */
export function registerChips(
  query: SubmittalListQuery,
  projects: readonly Project[],
): { chips: FilterChip[]; panelCount: number } {
  const chips: FilterChip[] = [];
  if (query.q) chips.push({ id: 'q', label: labels.search, value: query.q });
  const status = query.status?.join(', ');
  if (status) chips.push({ id: 'status', label: labels.status, value: query.status?.map((c) => statusText(c, projects)).join(', ') ?? '' });
  const revision = revisionSelectValue(query.revisionState);
  if (revision) chips.push({ id: 'revisionState', label: labels.revisionState, value: revisionText[revision] ?? revision });
  for (const key of ['location1', 'location3'] as const) {
    const value = query[key]?.join(', ');
    if (value) chips.push({ id: key, label: labels[key], value });
  }
  if (query.lookAhead) chips.push({ id: 'lookAhead', label: labels.show, value: labels.lookAhead[query.lookAhead] });
  if (query.overdueMin !== undefined || query.overdueMax !== undefined) {
    chips.push({ id: OVERDUE_AGE, label: labels.show, value: labels.overdueAge(query.overdueMin ?? 1, query.overdueMax) });
  }
  for (const key of TOGGLE_KEYS) {
    if (query[key] === true) chips.push({ id: key, label: labels.show, value: toggleLabels[key] });
  }
  return { chips, panelCount: chips.filter((chip) => chip.id !== 'q').length };
}

/** The patch that clears one register chip. */
export function removeRegisterChip(id: string): FilterPatch {
  if (id === OVERDUE_AGE) return { overdueMin: undefined, overdueMax: undefined };
  return { [id]: undefined } as FilterPatch;
}

