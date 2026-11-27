import { normaliseConsultantCode, type CodeNormalisation, type StatusAliasTable } from '@innovo/domain';

/**
 * The only place the unified importer calls the domain's status normalisation (docs/data/import-mapping.md 7.1).
 * `code` null = blank, typed UR / NS or unrecognised; `warning` UNKNOWN_STATUS = non-blank text that is not a status.
 */
export function readConsultantCode(raw: string | null, aliases?: StatusAliasTable): CodeNormalisation {
  return normaliseConsultantCode(raw, aliases);
}
