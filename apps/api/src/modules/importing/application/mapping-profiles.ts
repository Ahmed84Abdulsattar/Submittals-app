import type { MappingProfile, MappingProfileQuery } from '@innovo/contracts';
import { sameProjectCode } from '@innovo/domain';
import {
  LEGACY_CORE_REQUIRED,
  LEGACY_PROFILES,
  UNIFIED_PROFILES,
  customProfileId,
  type LegacyMapping,
  type MappingProfile as ImporterProfile,
} from '@innovo/importer';

/** The mapping profiles are data of packages/importer (ADR-0007, ADR-0011); this only shows them in the contract shape. */
const PUBLISHED_AT = '2026-10-17T00:00:00.000Z';

const UNIFIED_NAME: Readonly<Record<ImporterProfile['logType'], string>> = {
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
    name: UNIFIED_NAME[p.logType],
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
        kind: f.kind === 'input' ? ('input' as const) : ('calculated' as const),
      })),
    createdAt: PUBLISHED_AT,
  };
}

function legacyProfiles(): MappingProfile[] {
  return LEGACY_PROFILES.map((p) => ({
    id: p.id,
    kind: 'LEGACY' as const,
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
    createdAt: PUBLISHED_AT,
  }));
}

/** A project's saved legacy mapping as a mapping profile (its columns are header texts, so there are no aliases). */
export function savedMappingProfile(projectCode: string, saved: { readonly mapping: LegacyMapping; readonly savedAt: string }): MappingProfile {
  const { mapping } = saved;
  return {
    id: customProfileId(projectCode, mapping.logType),
    kind: 'LEGACY',
    templateVersion: 'legacy',
    logType: mapping.logType,
    name: `${projectCode} ${mapping.logType === 'SD' ? 'Shop Drawing' : 'Material'} log (saved mapping)`,
    sheet: mapping.sheet,
    projectCode,
    headerRow: mapping.headerRow,
    firstDataRow: mapping.headerRow + 1,
    projectCells: {},
    fields: Object.entries(mapping.columns).map(([field, header]) => ({ field, header, required: LEGACY_CORE_REQUIRED.includes(field as never), aliases: [], kind: 'input' as const })),
    createdAt: saved.savedAt,
  };
}

/** The unified profiles and the legacy ones; `projectCode` narrows legacy profiles to one project. */
export function mappingProfiles(query: MappingProfileQuery, projectCode: string | null): MappingProfile[] {
  return [...UNIFIED_PROFILES.map(unifiedProfile), ...legacyProfiles()]
    .filter((p) => query.kind === undefined || p.kind === query.kind)
    .filter((p) => query.logType === undefined || p.logType === query.logType)
    .filter((p) => projectCode === null || p.projectCode === null || sameProjectCode(p.projectCode, projectCode));
}
