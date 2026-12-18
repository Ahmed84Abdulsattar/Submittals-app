import type { ProblemCode } from '@innovo/contracts';
import type { DomainError } from '@innovo/domain';
import { ProblemException } from './problem.exception';

/**
 * A module's domain error as its problem: `codes` is the module's own list, and a code not on it is a 400 (the request
 * broke a rule). The rule is always named, never a bare 409 / 400: the UI shows the message and branches on the code.
 */
export function domainProblem(error: DomainError, codes: Readonly<Record<string, ProblemCode>>, path = ''): ProblemException {
  return new ProblemException(codes[error.code] ?? 'VALIDATION_FAILED', error.message, [{ path, message: error.message, code: error.code }]);
}
