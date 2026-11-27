import { UNIFIED_MS_V1, UNIFIED_SD_V1, LEGACY_PROFILES } from '@innovo/importer';
import {
  buildLegacyWorkbook,
  buildMsSampleWorkbook,
  buildSdSyntheticWorkbook,
  buildUnifiedWorkbook,
  msSampleRows,
} from '@innovo/importer/fixtures';
import type { SyncRequest } from './sync-request';
import { ADMIN } from './importing.fixture';

export { buildMsSampleWorkbook, buildSdSyntheticWorkbook };

const header = (code: string) => ({
  name: 'Sample Project',
  code,
  client: 'Client',
  consultant: 'Consultant',
  mainContractor: 'Contractor',
  reviewDaysRev0: 14,
  reviewDaysResubmission: 14,
});

/** The Material template sample (51 rows) with a chosen Project Code, optionally only its first `rows` rows. */
export function msWorkbook(code: string, rows = 51): Uint8Array {
  return buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: header(code), rows: msSampleRows().slice(0, rows) });
}

/** A Shop Drawing log (the unified template) with no rows: valid, for a log type check. */
export function emptySdWorkbook(code: string): Uint8Array {
  return buildUnifiedWorkbook({ profile: UNIFIED_SD_V1, header: header(code), rows: [] });
}

export const NOT_A_WORKBOOK = new TextEncoder().encode('this is not an xlsx file');

/** A legacy workbook for the first Material profile of the registry, with two plain rows. */
export function legacyMsWorkbook(): { bytes: Uint8Array; profileId: string; projectCode: string } {
  const profile = LEGACY_PROFILES.find((p) => p.logType === 'MS');
  if (profile === undefined) throw new TypeError('no legacy MS profile');
  const row = (ref: string, status: string) => ({
    submittalRef: ref,
    rev: 0,
    subcontractor: 'Sub A',
    dateSubmitted: '2026-08-01',
    dateReturned: '2026-08-20',
    status,
  });
  return {
    bytes: buildLegacyWorkbook(profile, [row('MS-LEG-001', 'A'), row('MS-LEG-002', 'C')]),
    profileId: profile.id,
    projectCode: profile.project,
  };
}

/** An upload request as the endpoint builds it. */
export function upload(bytes: Uint8Array, extra: Partial<SyncRequest> = {}): SyncRequest {
  return {
    actor: ADMIN,
    projectId: null,
    fileName: 'log.xlsx',
    bytes,
    logType: null,
    dryRun: false,
    trigger: 'UPLOAD',
    origin: 'UPLOAD',
    force: false,
    failIfBusy: false,
    sharepoint: null,
    legacy: null,
    ...extra,
  };
}
