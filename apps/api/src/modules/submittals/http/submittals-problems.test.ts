import { describe, expect, it } from 'vitest';
import { DomainProblems, toProblem } from '../../../common';
import { CorrectionFieldInConflictError, LogEditsDisabledError, RegisterIndexBusyError } from '../domain/errors';
import { SUBMITTALS_PROBLEMS } from './submittals-problems';

const answer = (error: Error) => toProblem(error, new DomainProblems([SUBMITTALS_PROBLEMS]));

describe('SUBMITTALS_PROBLEMS', () => {
  it('answers a register index still being built with 503 SERVICE_BUSY and Retry-After (ADR-0029)', () => {
    const { body, retryAfterSeconds, serverFault } = answer(new RegisterIndexBusyError());
    expect(body).toMatchObject({ status: 503, code: 'SERVICE_BUSY', errors: [{ path: '', code: 'SERVER_BUSY' }] });
    expect(retryAfterSeconds).toBe(5);
    expect(serverFault).toBe(false);
  });

  it('answers a correction conflict with 409 naming the rule, and the kill switch with its own code', () => {
    expect(answer(new CorrectionFieldInConflictError('remarks')).body).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      errors: [{ code: 'CORRECTION_FIELD_IN_CONFLICT' }],
    });
    expect(answer(new LogEditsDisabledError()).body.code).toBe('LOG_EDITS_DISABLED');
  });
});
