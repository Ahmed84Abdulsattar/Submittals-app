import {
  ChangePasswordSchema,
  submittalQueryFromParams,
  type SubmittalListQuery,
} from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { ProblemException } from '../problem/problem.exception';
import { ZodBody, ZodQuery } from './zod-pipes';

function problemOf(run: () => unknown): ProblemException {
  try {
    run();
  } catch (error) {
    if (error instanceof ProblemException) return error;
    throw error;
  }
  throw new Error('expected the pipe to throw');
}

describe('ZodBody', () => {
  const pipe = new ZodBody(ChangePasswordSchema);

  it('returns the parsed body', () => {
    expect(pipe.transform({ currentPassword: 'old', newPassword: 'a-long-enough-pass' })).toEqual({
      currentPassword: 'old',
      newPassword: 'a-long-enough-pass',
    });
  });

  it('rejects an invalid body with 400 field problems and no echo of the values', () => {
    const problem = problemOf(() =>
      // The password rule itself is the server's (D61); the schema only bounds the length.
      pipe.transform({ currentPassword: 'old', newPassword: 'secret'.repeat(40), extra: 1 }),
    );
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.errors?.map((e) => e.path)).toContain('newPassword');
    expect(JSON.stringify(problem.errors)).not.toContain('secretsecret');
  });

  it('treats a missing body as an empty object', () => {
    expect(problemOf(() => pipe.transform(undefined)).errors?.length).toBeGreaterThan(0);
  });
});

describe('ZodQuery', () => {
  const pipe = new ZodQuery<SubmittalListQuery>(submittalQueryFromParams);

  it('reads the wire format the web client writes', () => {
    const query = pipe.transform({
      page: '2',
      status: 'B,UR',
      sort: '-dateSubmitted',
      logType: 'SD',
    });
    expect(query).toMatchObject({ page: 2, status: ['B', 'UR'], logType: 'SD' });
    expect(query.sort).toEqual({ field: 'dateSubmitted', direction: 'desc' });
  });

  it('takes one log type, SD when absent, and refuses several (D40)', () => {
    expect(pipe.transform({}).logType).toBe('SD');
    expect(pipe.transform({ logType: 'AB' }).logType).toBe('AB');
    expect(problemOf(() => pipe.transform({ logType: 'SD,MS' })).code).toBe('VALIDATION_FAILED');
  });

  it('rejects unknown parameters', () => {
    expect(problemOf(() => pipe.transform({ nope: '1' })).code).toBe('VALIDATION_FAILED');
  });

  it('rejects a parameter sent twice or nested', () => {
    const twice = problemOf(() => pipe.transform({ status: ['A', 'B'] }));
    expect(twice.errors?.[0]?.path).toBe('status');
    expect(problemOf(() => pipe.transform({ q: { a: 'b' } })).code).toBe('VALIDATION_FAILED');
  });

  it('rejects a page size above the cap', () => {
    expect(problemOf(() => pipe.transform({ pageSize: '1000' })).errors?.[0]?.path).toBe(
      'pageSize',
    );
  });
});
