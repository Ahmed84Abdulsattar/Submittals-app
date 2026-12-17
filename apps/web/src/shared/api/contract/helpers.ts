import type { LogType, SyncRun } from '@innovo/contracts';
import { UNIFIED_AB_V1, UNIFIED_MS_V1, UNIFIED_SD_V1, writeWorkbook } from '@innovo/importer';
import {
  abSyntheticRows,
  SAMPLE_DASHBOARDS,
  buildUnifiedWorkbook,
  msSampleRows,
  sdSyntheticRows,
  type FixtureRow,
} from '@innovo/importer/fixtures';
import { expect } from 'vitest';
import { ApiError } from '../errors';
import { HttpApiClient } from '../http-api-client';
import type { ContractTarget } from './target';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** One API client per role, all pointing at the API under test. */
export interface Clients {
  readonly admin: HttpApiClient;
  readonly tm: HttpApiClient;
  readonly engineer: HttpApiClient;
  readonly viewer: HttpApiClient;
}

export function makeClients(target: ContractTarget): Clients {
  const make = (headers: Readonly<Record<string, string>>) =>
    new HttpApiClient(target.baseUrl, target.beforeRequest, headers);
  return {
    admin: make(target.roles.admin),
    tm: make(target.roles.technicalManager),
    engineer: make(target.roles.engineer),
    viewer: make(target.roles.viewer),
  };
}

/** State the ordered tests hand to each other, like a user session. */
export interface Shared {
  /** The project created by uploading the Material sample (code `ctr1`). */
  projectId: string;
  /** A second, small project for portfolio sums. */
  otherProjectId: string;
}

export const PROJECT_CODE = 'ctr1';
/** The contract projects read the Material sample: every view query names its one log type (D40). */
export const MS = { logType: 'MS' } as const;
export const OTHER_CODE = 'ctr2';

export interface WorkbookOptions {
  readonly code?: string;
  readonly logType?: LogType;
  readonly reviewDays?: { readonly rev0: number; readonly resubmission: number };
  /** Changes the sample rows (a later Excel version of the same log). */
  readonly edit?: (rows: FixtureRow[]) => FixtureRow[];
  /** Saves the totals Excel shows for the unchanged sample on the Dashboard sheet (ADR-0027). */
  readonly dashboard?: boolean;
}

const FIXTURES = {
  MS: { profile: UNIFIED_MS_V1, rows: () => msSampleRows() },
  SD: { profile: UNIFIED_SD_V1, rows: () => sdSyntheticRows() },
  AB: { profile: UNIFIED_AB_V1, rows: (code: string) => abSyntheticRows(code) },
} as const;

/**
 * An unified log as an uploaded File: the Material template sample (default), the synthetic Shop Drawing log or the
 * synthetic As Built log (sheet "AB Log").
 */
export function logFile(options: WorkbookOptions = {}): File {
  const logType = options.logType ?? 'MS';
  const fixture = FIXTURES[logType];
  const rows = fixture.rows(options.code ?? PROJECT_CODE);
  const days = options.reviewDays ?? { rev0: 14, resubmission: 14 };
  const bytes = buildUnifiedWorkbook({
    profile: fixture.profile,
    header: {
      name: 'Contract Test Project',
      code: options.code ?? PROJECT_CODE,
      client: 'Test Client',
      consultant: 'Test Consultant',
      mainContractor: 'Test Contractor',
      reviewDaysRev0: days.rev0,
      reviewDaysResubmission: days.resubmission,
    },
    rows: (options.edit ?? ((list) => list))(rows),
    ...(options.dashboard === true ? { dashboard: SAMPLE_DASHBOARDS[logType] } : {}),
  });
  return new File([bytes as BlobPart], `${options.code ?? PROJECT_CODE}-${logType}.xlsx`, {
    type: XLSX_TYPE,
  });
}

export const textFile = (name = 'notes.xlsx'): File =>
  new File(['this is not a workbook'], name, { type: XLSX_TYPE });

/** The same row of the fixture with some fields replaced, found by Submittal Ref. No. and Rev. */
export function editRow(
  ref: string,
  rev: number,
  fields: FixtureRow['fields'],
): (rows: FixtureRow[]) => FixtureRow[] {
  return (rows) =>
    rows.map((row) =>
      row.fields.submittalRef === ref && Number(row.fields.rev ?? 0) === rev
        ? { ...row, fields: { ...row.fields, ...fields } }
        : row,
    );
}

/** Asserts a call fails with the given status, problem code and (optionally) the code of its first error entry. */
export async function expectProblem(
  call: Promise<unknown>,
  status: number,
  code: string,
  errorCode?: string,
): Promise<ApiError> {
  const error = await call.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, `expected ${status} ${code}`).toBeInstanceOf(ApiError);
  const api = error as ApiError;
  expect(api.status).toBe(status);
  expect(api.code).toBe(code);
  if (errorCode !== undefined) expect(api.problem?.errors?.[0]?.code).toBe(errorCode);
  return api;
}

/** Polls a run until it has left RUNNING (the mock finishes at once; a real backend takes a moment). */
export async function settled(
  client: HttpApiClient,
  projectId: string,
  run: SyncRun,
): Promise<SyncRun> {
  let current = run;
  for (let i = 0; i < 50 && current.status === 'RUNNING'; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    current = await client.getSyncRun(projectId, run.id);
  }
  return current;
}

/** The first bytes of a blob, to tell an xlsx (PK) from a PDF (%PDF). */
export async function magic(blob: Blob): Promise<string> {
  return new TextDecoder('latin1').decode(new Uint8Array(await blob.slice(0, 4).arrayBuffer()));
}

/** Rows of the old-format Shop Drawing log of `genericLogFile`: Submittal Ref., revision, date, title, outcome. */
export const GENERIC_ROWS: readonly (readonly (string | number)[])[] = [
  ['SD-001', 0, '2026-01-12', 'Facade bracket drawings', 'A'],
  ['SD-001', 1, '2026-02-02', 'Facade bracket drawings', 'B'],
  ['SD-002', 0, '2026-01-20', 'Roof edge detail', 'C'],
];

/**
 * An old-format Shop Drawing log in a layout no registered profile knows: the headers are recognised except the outcome
 * ("Outcome" is not a known spelling of the consultant status), so the importer must ask for a mapping (D23).
 */
export function genericLogFile(name = 'old-sd-log.xlsx'): File {
  const bytes = writeWorkbook([
    {
      name: 'Log',
      header: ['Transmittal No', 'Revision', 'Date Submitted', 'Subject', 'Outcome'],
      rows: GENERIC_ROWS,
    },
  ]);
  return new File([bytes as BlobPart], name, { type: XLSX_TYPE });
}
