import type { LogType } from '@innovo/contracts';
import { UNIFIED_PROFILES, importUnified, type WorkbookInput } from '@innovo/importer';
import type { ParsedFile } from './parsed-file';

export interface UnifiedParseOptions {
  /** The app's today; the file's own `=TODAY()` cell is ignored. */
  readonly reportDate: string;
  /** Upload target: a different Project Code in C4 rejects the file (PROJECT_CODE_MISMATCH). */
  readonly expectedProjectCode: string | null;
  readonly expectedLogType: LogType | null;
}

/** Reads a unified log (`SD Log` / `MS Log`) with the importer and reports it in the shape the sync service applies. */
export function parseUnified(input: WorkbookInput, options: UnifiedParseOptions): ParsedFile {
  const result = importUnified(input, {
    reportDate: options.reportDate,
    ...(options.expectedProjectCode === null
      ? {}
      : { expectedProjectCode: options.expectedProjectCode }),
    ...(options.expectedLogType === null ? {} : { expectedLogType: options.expectedLogType }),
  });
  const profile = UNIFIED_PROFILES.find((p) => p.id === result.profile?.id);
  return {
    source: 'UNIFIED',
    logType: result.profile?.logType ?? options.expectedLogType ?? 'SD',
    profileId: result.profile?.id ?? null,
    templateVersion: result.profile?.templateVersion ?? null,
    sheet: profile?.sheet ?? '',
    project: result.project,
    records: result.records,
    skipped: result.skipped,
    review: result.review,
    warnings: result.warnings,
    fileWarnings: result.fileWarnings,
    rejection: result.rejection,
    lists: result.lists,
    fileLastSaved: result.fileLastSaved,
    dashboard: result.dashboard,
    normalisedStatuses: result.summary.normalisedStatuses,
    mepExcluded: 0,
  };
}
