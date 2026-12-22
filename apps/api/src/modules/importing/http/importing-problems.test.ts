import { PayloadTooLargeException, type ExecutionContext } from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { DomainProblems, toProblem } from '../../../common';
import { UploadTooLargeInterceptor } from '../../../common/http/upload-too-large';
import {
  ImportFileRejectedError,
  LegacyProfileLogMismatchError,
  WorkbookReaderBusyError,
  WorkbookReaderStoppedError,
} from '../domain/errors';
import { IMPORTING_PROBLEMS } from './importing-problems';

const answer = (error: unknown) => toProblem(error, new DomainProblems([IMPORTING_PROBLEMS]));

describe('IMPORTING_PROBLEMS', () => {
  it('answers a rejected file with 422 IMPORT_FILE_INVALID naming the reason on the file part', () => {
    expect(answer(new ImportFileRejectedError('NOT_XLSX', 'Not a workbook')).body).toMatchObject({
      status: 422,
      code: 'IMPORT_FILE_INVALID',
      errors: [{ path: 'file', message: 'Not a workbook', code: 'NOT_XLSX' }],
    });
  });

  it('points a legacy profile of the other log at the logType field', () => {
    expect(answer(new LegacyProfileLogMismatchError('SD', 'MS')).body.errors).toEqual([
      { path: 'logType', message: 'The profile reads SD logs, not MS', code: 'LEGACY_PROFILE_LOG_MISMATCH' },
    ]);
  });

  it('answers busy workbook readers with 429 and the Retry-After the pool gave', () => {
    expect(answer(new WorkbookReaderBusyError(9))).toMatchObject({ retryAfterSeconds: 9, body: { status: 429, code: 'TOO_MANY_REQUESTS' } });
  });

  it('answers stopped workbook readers (a deploy) with 503 SERVICE_BUSY and Retry-After, not a server fault', () => {
    const { body, serverFault, retryAfterSeconds } = answer(new WorkbookReaderStoppedError());
    expect(body).toMatchObject({ status: 503, code: 'SERVICE_BUSY', errors: [{ code: 'WORKBOOK_READER_STOPPED' }] });
    expect(serverFault).toBe(false);
    expect(retryAfterSeconds).toBe(5);
  });

  it('answers an upload the parser stopped as too large like a rejected file (422 TOO_LARGE)', async () => {
    const interceptor = new UploadTooLargeInterceptor(() => new ImportFileRejectedError('TOO_LARGE', 'The file is larger than the upload limit.'));
    const handler = { handle: () => throwError(() => new PayloadTooLargeException('File too large')) };
    const error: unknown = await lastValueFrom(interceptor.intercept({} as ExecutionContext, handler)).catch((e: unknown) => e);
    expect(answer(error).body).toMatchObject({ status: 422, code: 'IMPORT_FILE_INVALID', errors: [{ path: 'file', code: 'TOO_LARGE' }] });
  });
});
