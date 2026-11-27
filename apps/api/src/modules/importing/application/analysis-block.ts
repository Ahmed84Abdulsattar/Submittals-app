import type { AnalysisBlockedReason } from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import { LegacyUploadRefusedError, ProjectArchivedError } from '../domain/errors';
import type { FileRepository, ProjectRef } from './ports';

/**
 * The refusals the commit applies to an existing project that the file itself cannot fix: an ARCHIVED project, and an
 * old-format file for a project + log that has switched to the unified file (ADR-0011). Same codes and words as the commit.
 */
export async function blockedReasonOf(
  files: FileRepository,
  project: ProjectRef | null,
  format: 'UNIFIED' | 'LEGACY',
  logType: LogType,
): Promise<AnalysisBlockedReason | null> {
  if (project === null) return null;
  if (project.status === 'ARCHIVED') return { code: 'PROJECT_ARCHIVED', message: new ProjectArchivedError(project.code).message };
  if (format === 'LEGACY' && (await files.activeUnified(project.id, logType)).length > 0) {
    return { code: 'LEGACY_UPLOAD_REFUSED', message: new LegacyUploadRefusedError().message };
  }
  return null;
}
