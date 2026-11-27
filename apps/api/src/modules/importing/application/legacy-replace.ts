import type { LogType } from '@innovo/domain';
import type { FileRepository } from './ports';

/**
 * A new legacy upload replaces the project's single ACTIVE legacy file of that log (so a re-upload of an updated old log does
 * not count its rows twice). With none, or several, nothing is replaced.
 */
export async function soleActiveLegacy(files: FileRepository, projectId: string, logType: LogType): Promise<string | null> {
  const active = (await files.ofLog(projectId, logType)).filter((f) => f.source === 'LEGACY' && f.status === 'ACTIVE');
  return active.length === 1 ? (active[0]?.id ?? null) : null;
}
