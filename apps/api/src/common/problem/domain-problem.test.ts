import { DomainError } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { domainProblem } from './domain-problem';

class BrokenRule extends DomainError {
  readonly code = 'BROKEN_RULE';
}

describe('domainProblem', () => {
  const error = new BrokenRule('Not like this.');

  it('uses the code the module gives the error, and names the rule and the field', () => {
    expect(domainProblem(error, { BROKEN_RULE: 'CONFLICT' }, 'logType')).toMatchObject({
      code: 'CONFLICT', detail: 'Not like this.', errors: [{ path: 'logType', message: 'Not like this.', code: 'BROKEN_RULE' }],
    });
  });

  it('answers an error the module does not list as a broken request rule', () => {
    expect(domainProblem(error, {})).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: '', code: 'BROKEN_RULE' }] });
  });
});
