import { DomainError, FieldNotCorrectableError } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { DomainProblems, type DomainProblemTable } from './domain-problems';
import { toProblem } from './to-problem';

class BrokenRule extends DomainError {
  readonly code = 'BROKEN_RULE';
}

class WaitRule extends DomainError {
  readonly code = 'WAIT_RULE';

  constructor(readonly seconds: number) {
    super(`Wait ${seconds} s.`);
  }
}

const answer = (error: DomainError, ...tables: DomainProblemTable[]) => toProblem(error, new DomainProblems(tables));

describe('DomainProblems', () => {
  it('answers a listed code with its problem and always names the rule', () => {
    expect(answer(new BrokenRule('Not like this.'), { BROKEN_RULE: 'CONFLICT' })).toEqual({
      serverFault: false,
      body: {
        type: 'about:blank',
        title: 'Conflict',
        status: 409,
        code: 'CONFLICT',
        detail: 'Not like this.',
        errors: [{ path: '', message: 'Not like this.', code: 'BROKEN_RULE' }],
      },
    });
  });

  it('answers a code no table lists as a broken request rule (400)', () => {
    expect(answer(new BrokenRule('Not like this.')).body).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      errors: [{ path: '', code: 'BROKEN_RULE' }],
    });
  });

  it('points at the field, names a more precise rule and adds the members the table asks for', () => {
    const table: DomainProblemTable = {
      BROKEN_RULE: { problem: 'VALIDATION_FAILED', field: (e) => `${e.code.toLowerCase()}.x`, rule: 'MORE_PRECISE', extend: () => ({ failedRules: ['length'] }) },
    };
    expect(answer(new BrokenRule('No.'), table).body).toMatchObject({
      errors: [{ path: 'broken_rule.x', message: 'No.', code: 'MORE_PRECISE' }],
      failedRules: ['length'],
    });
  });

  it('tells the client when to come back, fixed or read from the error', () => {
    expect(answer(new WaitRule(7), { WAIT_RULE: { problem: 'TOO_MANY_REQUESTS', retryAfterSeconds: 3 } }).retryAfterSeconds).toBe(3);
    const fromError: DomainProblemTable = {
      WAIT_RULE: { problem: 'TOO_MANY_REQUESTS', retryAfterSeconds: (e) => (e instanceof WaitRule ? e.seconds : 1) },
    };
    expect(answer(new WaitRule(7), fromError)).toMatchObject({ retryAfterSeconds: 7, body: { status: 429 } });
    expect(answer(new BrokenRule('x'), { BROKEN_RULE: 'CONFLICT' })).not.toHaveProperty('retryAfterSeconds');
  });

  it('answers a code mapped to INTERNAL as a server fault without its message', () => {
    const { body, serverFault } = answer(new BrokenRule('secret upstream detail'), { BROKEN_RULE: 'INTERNAL' });
    expect(serverFault).toBe(true);
    expect(body).toEqual({ type: 'about:blank', title: 'Unexpected error', status: 500, code: 'INTERNAL' });
  });

  it('answers the errors of packages/domain without any module table', () => {
    expect(answer(new FieldNotCorrectableError('submittalRef')).body.code).toBe('FIELD_NOT_CORRECTABLE');
  });

  it('refuses a code two module tables list', () => {
    expect(() => new DomainProblems([{ BROKEN_RULE: 'CONFLICT' }, { BROKEN_RULE: 'NOT_FOUND' }])).toThrow('BROKEN_RULE');
  });
});
