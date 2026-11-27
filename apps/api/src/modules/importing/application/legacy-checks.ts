import { sameProjectCode, type LogType } from '@innovo/domain';
import { LEGACY_PROFILES, type LegacyLogType } from '@innovo/importer';
import { LegacyAsBuiltNotSupportedError, LegacyProfileLogMismatchError, LegacyUploadRefusedError } from '../domain/errors';
import type { ParsedFile } from './parse-file';
import type { ProjectRef } from './ports';

/** Old-format logs are SD or MS only (D41): an As Built request for a legacy file is refused before anything is stored. */
export function legacyLogTypeOf(logType: LogType): LegacyLogType {
  if (logType === 'AB') throw new LegacyAsBuiltNotSupportedError();
  return logType;
}

/** Once a project + log has switched to the unified file, legacy uploads are closed (ADR-0011). */
export function assertNotSwitched(switched: boolean): void {
  if (switched) throw new LegacyUploadRefusedError();
}

/**
 * The checks that follow a legacy parse: the profile must read the requested log type, and it belongs to one project
 * (a file of another project's profile becomes a rejection, not an error: nothing is imported).
 */
export function checkLegacyParse(
  parsed: ParsedFile,
  requested: LogType | null,
  profileId: string,
  project: ProjectRef,
): ParsedFile {
  if (parsed.rejection !== null) return parsed;
  if (requested !== null && parsed.logType !== requested) throw new LegacyProfileLogMismatchError(parsed.logType, requested);
  const profile = LEGACY_PROFILES.find((p) => p.id === profileId);
  if (profile === undefined || sameProjectCode(profile.project, project.code)) return parsed;
  const message = `Profile ${profile.id} belongs to project ${profile.project}, not ${project.code}.`;
  return { ...parsed, rejection: { code: 'PROJECT_CODE_MISMATCH', message } };
}
