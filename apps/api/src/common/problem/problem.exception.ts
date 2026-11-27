import type { FieldProblem, ProblemCode } from '@innovo/contracts';

/**
 * A business-case failure of a use case or guard that is not a typed domain error. The exception filter turns it into
 * problem+json with the status of its code (the same codes the mock API answers).
 */
export class ProblemException extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly detail?: string,
    readonly errors?: readonly FieldProblem[],
  ) {
    super(detail ?? code);
    this.name = 'ProblemException';
  }
}

export const unauthenticated = (detail = 'Not signed in.') =>
  new ProblemException('UNAUTHENTICATED', detail);

export const forbidden = (detail: string, ruleCode?: string) =>
  new ProblemException(
    'FORBIDDEN',
    detail,
    ruleCode === undefined ? undefined : [{ path: '', message: detail, code: ruleCode }],
  );

export const notFound = (what: string) =>
  new ProblemException('NOT_FOUND', `${what} was not found.`);

export const conflict = (detail: string, ruleCode?: string) =>
  new ProblemException(
    'CONFLICT',
    detail,
    ruleCode === undefined ? undefined : [{ path: '', message: detail, code: ruleCode }],
  );
