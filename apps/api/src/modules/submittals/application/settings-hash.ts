import { createHash } from 'node:crypto';
import type { ProjectSettings } from '@innovo/domain';

/**
 * One value for everything a project's settings make the rules answer: part of the stamp of a cached log (ADR-0020) and
 * of a log's register index (ADR-0029). Equal settings, equal hash.
 */
export function settingsHashOf(settings: ProjectSettings): string {
  return createHash('sha256').update(JSON.stringify(settings)).digest('base64');
}
