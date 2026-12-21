import { describe, expect, it } from 'vitest';
import { sourceFileRefOf, type SourceFileWithProfile } from './source-file-ref';

const ROW = {
  id: 'f1', projectId: 'p1', logType: 'SD', source: 'UNIFIED', origin: 'SHAREPOINT', sharepointItemId: 'item-1', eTag: '"e1"',
  path: 'Submittals/i128 SD.xlsx', fileName: 'i128 SD.xlsx', lastModifiedAt: new Date('2026-12-01T08:00:00.000Z'), templateVersion: 'unified-v2',
  profile: { code: 'unified-v2-sd' }, status: 'ACTIVE', lastSyncRunId: 'r1', contentSha256: 'abc', storageKey: 'k', sizeBytes: null,
} as unknown as SourceFileWithProfile;

describe('sourceFileRefOf: the one mapping of a source file to the contract (projects and importing)', () => {
  it('maps every field of the contract, the profile by its code', () => {
    expect(sourceFileRefOf(ROW)).toEqual({
      id: 'f1', projectId: 'p1', logType: 'SD', source: 'UNIFIED', origin: 'SHAREPOINT', sharepointItemId: 'item-1', eTag: '"e1"',
      path: 'Submittals/i128 SD.xlsx', fileName: 'i128 SD.xlsx', lastModified: '2026-12-01T08:00:00.000Z', templateVersion: 'unified-v2',
      profileId: 'unified-v2-sd', status: 'ACTIVE', lastSyncRunId: 'r1',
    });
  });

  it('a file without a profile has none', () => {
    expect(sourceFileRefOf({ ...ROW, profile: null }).profileId).toBeNull();
  });
});
