import type {
  FilterOptions,
  LogType,
  MappingProfile,
  MappingProfileQuery,
} from '@innovo/contracts';
import { hasLocations, subcontractorKey } from '@innovo/domain';
import { UNIFIED_PROFILES, type MappingProfile as ImporterProfile } from '@innovo/importer';
import { LEGACY_CORE_REQUIRED, LEGACY_PROFILES, customProfileId } from '@innovo/importer';
import { isLive, type RowView } from './rows';

const lowerCase = (text: string): string => text.toLowerCase();

/** Distinct non-blank values, first spelling of each `keyOf` kept, sorted. */
const unique = (
  values: readonly (string | null)[],
  keyOf: (text: string) => string = lowerCase,
): string[] => {
  const seen = new Map<string, string>();
  for (const value of values) {
    const text = value?.trim();
    if (text && !seen.has(keyOf(text))) seen.set(keyOf(text), text);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

/**
 * GET /projects/{id}/filter-options?logType=: the distinct values present in the live data of one log (D40); locations
 * for the Shop Drawing template only (SD, AB). Subcontractor spellings with the same key are one option (ADR-0015 C).
 */
export function filterOptionsOf(views: readonly RowView[], logType: LogType): FilterOptions {
  const live = views.filter((v) => isLive(v) && v.effective.row.logType === logType);
  const rows = hasLocations(logType) ? live.map((v) => v.effective.row) : [];
  return {
    subcontractors: unique(
      live.map((v) => v.ev.subcontractor.mergedName ?? v.effective.row.subcontractor),
      subcontractorKey,
    ),
    location1: unique(rows.map((r) => r.location1)),
    location2: unique(rows.map((r) => r.location2)),
    location3: unique(rows.map((r) => r.location3)),
    categories: unique(live.map((v) => v.ev.classification.category)),
    groups: unique(live.map((v) => v.ev.classification.group)),
    disciplines: unique(live.map((v) => v.ev.classification.discipline)),
  };
}

const NOW = '2026-10-17T00:00:00.000Z';

const UNIFIED_NAMES: Readonly<Record<LogType, string>> = {
  SD: 'Unified Shop Drawing log',
  MS: 'Unified Material Submittal log',
  AB: 'Unified As Built log',
};

function unifiedProfile(p: ImporterProfile): MappingProfile {
  return {
    id: p.id,
    kind: 'UNIFIED',
    templateVersion: p.templateVersion,
    logType: p.logType,
    name: UNIFIED_NAMES[p.logType],
    sheet: p.sheet,
    projectCode: null,
    headerRow: p.headerRow,
    firstDataRow: p.firstDataRow,
    projectCells: { ...p.projectCells },
    fields: p.fields
      .filter((f) => f.kind !== 'ignored')
      .map((f) => ({
        field: f.field,
        header: f.header,
        required: f.required,
        aliases: [...f.aliases],
        kind: f.kind === 'input' ? 'input' : 'calculated',
      })),
    createdAt: NOW,
  };
}

function legacyProfiles(): MappingProfile[] {
  return LEGACY_PROFILES.map((p) => ({
    id: p.id,
    kind: 'LEGACY',
    templateVersion: 'legacy',
    logType: p.logType,
    name: `${p.project} ${p.logType === 'SD' ? 'Shop Drawing' : 'Material'} log (${p.sheet})`,
    sheet: p.sheet,
    projectCode: p.project,
    headerRow: p.headerRow,
    firstDataRow: p.firstDataRow,
    projectCells: {},
    fields: Object.entries(p.columns).map(([field, column]) => ({
      field,
      header: p.headers[field as keyof typeof p.headers] ?? column,
      required: p.headers[field as keyof typeof p.headers] !== undefined,
      aliases: [],
      kind: 'input' as const,
    })),
    createdAt: NOW,
  }));
}

/** The profile saved from an admin's confirmed legacy mapping (D23): field -> header text of the chosen sheet. */
export function savedLegacyProfile(
  projectCode: string,
  saved: {
    readonly logType: 'SD' | 'MS';
    readonly sheet: string;
    readonly headerRow: number;
    readonly columns: Readonly<Record<string, string>>;
    readonly savedAt: string;
  },
): MappingProfile {
  return {
    id: customProfileId(projectCode, saved.logType),
    kind: 'LEGACY',
    templateVersion: 'legacy-custom',
    logType: saved.logType,
    name:
      projectCode +
      (saved.logType === 'SD' ? ' Shop Drawing' : ' Material') +
      ' log (' +
      saved.sheet +
      ', saved mapping)',
    sheet: saved.sheet,
    projectCode,
    headerRow: saved.headerRow,
    firstDataRow: saved.headerRow + 1,
    projectCells: {},
    fields: Object.entries(saved.columns).map(([field, header]) => ({
      field,
      header,
      required: LEGACY_CORE_REQUIRED.some((f) => f === field),
      aliases: [],
      kind: 'input' as const,
    })),
    createdAt: saved.savedAt,
  };
}

/** GET /mapping-profiles: the unified profiles and the legacy ones; `projectCode` narrows legacy profiles to a project. */
export function mappingProfiles(
  query: MappingProfileQuery,
  projectCode: string | null,
): MappingProfile[] {
  return [...UNIFIED_PROFILES.map(unifiedProfile), ...legacyProfiles()]
    .filter((p) => query.kind === undefined || p.kind === query.kind)
    .filter((p) => query.logType === undefined || p.logType === query.logType)
    .filter(
      (p) =>
        projectCode === null ||
        p.projectCode === null ||
        p.projectCode.toLowerCase() === projectCode.toLowerCase(),
    );
}
