import { PROBLEM_CODES, ProblemDetailsSchema } from '@innovo/contracts';
import {
  CorrectionStateError,
  FieldNotCorrectableError,
  MonthNotClosedError,
  UnknownStatusCodeError,
  InvalidDateError,
} from '@innovo/domain';
import { ImportLimitError } from '@innovo/importer';
import { BadRequestException, HttpException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ProblemException, notFound } from './problem.exception';
import { toProblem } from './to-problem';

describe('toProblem', () => {
  it('maps a ProblemException to its code, status and detail', () => {
    const { body, serverFault } = toProblem(notFound('Project "x"'));
    expect(body).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      detail: 'Project "x" was not found.',
    });
    expect(serverFault).toBe(false);
  });

  it('maps domain errors like the mock does', () => {
    expect(toProblem(new FieldNotCorrectableError('submittalRef')).body).toMatchObject({
      status: 400,
      code: 'FIELD_NOT_CORRECTABLE',
      errors: [{ path: '', code: 'FIELD_NOT_CORRECTABLE' }],
    });
    expect(toProblem(new CorrectionStateError('c1', 'RESOLVED')).body.status).toBe(409);
    expect(toProblem(new MonthNotClosedError('2026-09', 'SD')).body.code).toBe('NOT_FOUND');
    expect(toProblem(new InvalidDateError('x')).body.code).toBe('VALIDATION_FAILED');
  });

  it('treats a configuration fault as a server fault without leaking its message', () => {
    const { body, serverFault } = toProblem(new UnknownStatusCodeError('Z'));
    expect(body).toEqual({
      type: 'about:blank',
      title: 'Unexpected error',
      status: 500,
      code: 'INTERNAL',
    });
    expect(serverFault).toBe(true);
  });

  it('maps importer limit errors to 422 IMPORT_FILE_INVALID', () => {
    const { body } = toProblem(
      new ImportLimitError('NOT_XLSX', 'The file is not an .xlsx workbook'),
    );
    expect(body).toMatchObject({
      status: 422,
      code: 'IMPORT_FILE_INVALID',
      errors: [{ path: 'file', code: 'NOT_XLSX' }],
    });
  });

  it('maps a ZodError to field problems', () => {
    const result = z.object({ reason: z.string().min(3) }).safeParse({ reason: '' });
    if (result.success) throw new Error('expected a failure');
    const { body } = toProblem(result.error);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(body.errors?.[0]?.path).toBe('reason');
  });

  it('maps framework errors by status and hides unknown routes details', () => {
    expect(toProblem(new NotFoundException('Cannot GET /api/zzz')).body).toMatchObject({
      status: 404,
      detail: 'This route does not exist.',
    });
    expect(toProblem(new HttpException('no', 405)).body.code).toBe('METHOD_NOT_ALLOWED');
    expect(toProblem({ status: 413, message: 'request entity too large' }).body).toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
    expect(toProblem({ status: 429, message: 'slow down' }).body.code).toBe('TOO_MANY_REQUESTS');
    expect(toProblem({ status: 400, message: 'Unexpected token' }).body.code).toBe('VALIDATION_FAILED');
  });

  it('answers INTERNAL for anything else and never exposes the message', () => {
    const { body, serverFault } = toProblem(new Error('secret connection string'));
    expect(body.code).toBe('INTERNAL');
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(serverFault).toBe(true);
  });

  it('always produces a body the contract accepts, for every problem code', () => {
    for (const code of PROBLEM_CODES) {
      const { body } = toProblem(new ProblemException(code, 'detail'));
      expect(ProblemDetailsSchema.safeParse(body).success).toBe(true);
    }
  });

  it('names the multipart limit multer refused (L6), so the 400 / 413 says what to fix', () => {
    const tooMany = new BadRequestException('Too many fields', { cause: Object.assign(new Error('Too many fields'), { code: 'LIMIT_FIELD_COUNT' }) });
    expect(toProblem(tooMany).body).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', errors: [{ path: '', code: 'LIMIT_FIELD_COUNT' }] });
    const long = new BadRequestException('Field value too long - note', { cause: Object.assign(new Error('x'), { code: 'LIMIT_FIELD_VALUE', field: 'note' }) });
    expect(toProblem(long).body).toMatchObject({ errors: [{ path: 'note', code: 'LIMIT_FIELD_VALUE' }] });
    const big = new PayloadTooLargeException('File too large', { cause: Object.assign(new Error('x'), { code: 'LIMIT_FILE_SIZE', field: 'file' }) });
    expect(toProblem(big).body).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE', errors: [{ path: 'file', code: 'LIMIT_FILE_SIZE' }] });
    expect(toProblem(new BadRequestException('plain')).body.errors).toBeUndefined();
  });
});
