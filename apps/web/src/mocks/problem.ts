import {
  DOMAIN_ERROR_PROBLEM,
  PROBLEM_STATUS,
  PROBLEM_TITLES,
  type FieldProblem,
  type ProblemCode,
  type ProblemDetails,
} from '@innovo/contracts';
import { DomainError } from '@innovo/domain';
import { HttpResponse } from 'msw/http';
import type { ZodError } from 'zod';

const TITLES = PROBLEM_TITLES;
const STATUS = PROBLEM_STATUS;

/** A business-case failure raised inside a handler; `toResponse` turns it into problem+json. */
export class MockProblem extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly detail?: string,
    readonly errors?: FieldProblem[],
    /** Extra problem members of one code, e.g. `failedRules` of PASSWORD_TOO_WEAK (D61). */
    readonly extra?: Pick<ProblemDetails, 'failedRules'>,
  ) {
    super(detail ?? TITLES[code]);
    this.name = 'MockProblem';
  }
}

export const notFound = (what: string) => new MockProblem('NOT_FOUND', `${what} was not found.`);
export const forbidden = (detail: string) => new MockProblem('FORBIDDEN', detail);
export const conflict = (detail: string, code?: string) =>
  new MockProblem(
    'CONFLICT',
    detail,
    code === undefined ? undefined : [{ path: '', message: detail, code }],
  );

export function fieldProblems(error: ZodError): FieldProblem[] {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

/** Domain error code to the problem it is shown as (shared with the API). Anything not listed is a rule violation: 400. */
const DOMAIN_PROBLEMS = DOMAIN_ERROR_PROBLEM;

function problemResponse(
  code: ProblemCode,
  detail?: string,
  errors?: FieldProblem[],
  extra?: Pick<ProblemDetails, 'failedRules'>,
): Response {
  const body: ProblemDetails = {
    type: 'about:blank',
    title: TITLES[code],
    status: STATUS[code],
    code,
    ...(detail === undefined ? {} : { detail }),
    ...(errors === undefined ? {} : { errors }),
    ...extra,
  };
  return HttpResponse.json(body, {
    status: STATUS[code],
    headers: { 'content-type': 'application/problem+json' },
  });
}

/** The one place handler failures become HTTP answers (the mock's exception filter). */
export async function toResponse(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof MockProblem)
      return problemResponse(error.code, error.detail, error.errors, error.extra);
    if (error instanceof DomainError) {
      const code = DOMAIN_PROBLEMS[error.code] ?? 'VALIDATION_FAILED';
      return problemResponse(code, error.message, [
        { path: '', message: error.message, code: error.code },
      ]);
    }
    return problemResponse('INTERNAL', error instanceof Error ? error.message : undefined);
  }
}

/** A handler answering a route that does not exist in the API: 404 (create-row, patch and create-revision are gone). */
export const gone = (): Response => problemResponse('NOT_FOUND', 'This route does not exist.');
export const methodNotAllowed = (detail: string): Response =>
  problemResponse('METHOD_NOT_ALLOWED', detail);
