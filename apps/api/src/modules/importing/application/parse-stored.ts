import type { LogType } from '@innovo/domain';
import type { ParsedFile } from './parse-file';
import type { LegacyMappings, ProjectRef, StoredFile } from './ports';
import type { WorkbookReader } from './workbook-jobs';

/** Reads the kept copy of a file version again, the way it was read the first time (decision of a held run, undo of an import). */
export async function parseStoredFile(
  file: StoredFile,
  logType: LogType,
  project: ProjectRef,
  bytes: Uint8Array,
  deps: { readonly mappings: LegacyMappings; readonly today: string; readonly reader: WorkbookReader },
): Promise<ParsedFile> {
  const { reader } = deps;
  if (file.source === 'UNIFIED') {
    return reader.read('unified', { bytes, options: { reportDate: deps.today, expectedProjectCode: project.code, expectedLogType: logType } });
  }
  if (file.profileId?.startsWith('legacy-custom-') === true) {
    const mapping = await deps.mappings.find(project.code, logType);
    if (mapping !== null) return reader.read('legacyMapping', { bytes, mapping, projectCode: project.code, sourceFileId: file.id });
  }
  return reader.read('legacy', { bytes, profileId: file.profileId ?? '', sourceFileId: file.id });
}
