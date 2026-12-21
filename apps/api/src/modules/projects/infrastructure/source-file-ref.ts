import type { SourceFileRef } from '@innovo/contracts';
import type { Prisma } from '../../../database';

/** What a `source_files` read includes to give the contract's file: the mapping profile's code. */
export const SOURCE_FILE_WITH_PROFILE = { profile: { select: { code: true } } } as const;
export type SourceFileWithProfile = Prisma.SourceFileGetPayload<{ include: typeof SOURCE_FILE_WITH_PROFILE }>;

/**
 * A `source_files` row as the contract's `SourceFileRef`: the one mapping of the project's files (`projects`) and of a
 * log's files (`importing`, through the index of `projects`).
 */
export const sourceFileRefOf = (f: SourceFileWithProfile): SourceFileRef => ({
  id: f.id,
  projectId: f.projectId,
  logType: f.logType,
  source: f.source,
  origin: f.origin,
  sharepointItemId: f.sharepointItemId,
  eTag: f.eTag,
  path: f.path,
  fileName: f.fileName,
  lastModified: f.lastModifiedAt.toISOString(),
  templateVersion: f.templateVersion,
  profileId: f.profile?.code ?? null,
  status: f.status,
  lastSyncRunId: f.lastSyncRunId,
});
