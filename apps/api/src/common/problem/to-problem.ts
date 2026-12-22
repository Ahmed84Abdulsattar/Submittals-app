import {
  PROBLEM_STATUS,
  PROBLEM_TITLES,
  type FieldProblem,
  type ProblemCode,
  type ProblemDetails,
} from '@innovo/contracts';
import { DomainError } from '@innovo/domain';
import { ImportLimitError } from '@innovo/importer';
import { HttpException } from '@nestjs/common';
import { ZodError } from 'zod';
import { BUSY_RETRY_AFTER_SECONDS, busyProblem } from '../http/heavy-route';
import { DomainProblems, valueOf } from './domain-problems';
import { ProblemException } from './problem.exception';

export function fieldProblems(error: ZodError): FieldProblem[] {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

/** An answer in problem+json form, plus whether it is a server fault that must be logged as an error. */
export interface Translated {
  readonly body: ProblemDetails;
  readonly serverFault: boolean;
  /** Set when the client should come back later (D68): the filter sends it as Retry-After and logs a warning. */
  readonly retryAfterSeconds?: number;
}

/**
 * Prisma P2028 "Unable to start a transaction in the given time": no database connection came free within the pool
 * wait (DATABASE_POOL_WAIT_MS). A capacity problem, not a bug: the client is told to come back (D68). Only that case:
 * the other P2028 causes (a transaction that expired or was closed) stay server faults (500).
 */
const START_TIMEOUT = /unable to start a transaction in the given time/i;

function isPoolTimeout(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === 'P2028' && START_TIMEOUT.test(error.message);
}

function build(
  code: ProblemCode,
  detail?: string,
  errors?: readonly FieldProblem[],
): ProblemDetails {
  return {
    type: 'about:blank',
    title: PROBLEM_TITLES[code],
    status: PROBLEM_STATUS[code],
    code,
    ...(detail === undefined ? {} : { detail }),
    ...(errors === undefined || errors.length === 0 ? {} : { errors: [...errors] }),
  };
}

/** Framework HTTP errors (unknown route, body-parser failures) mapped to the closest problem code. */
function fromHttpStatus(status: number, message: string): ProblemDetails {
  if (status === 401) return build('UNAUTHENTICATED', message);
  if (status === 403) return build('FORBIDDEN', message);
  if (status === 404) return build('NOT_FOUND', 'This route does not exist.');
  if (status === 405) return build('METHOD_NOT_ALLOWED', message);
  if (status === 409) return build('CONFLICT', message);
  if (status === 413) return build('PAYLOAD_TOO_LARGE', 'The request body is too large.');
  if (status === 415) return build('UNSUPPORTED_MEDIA_TYPE', message);
  if (status === 429) return build('TOO_MANY_REQUESTS', message);
  if (status >= 400 && status < 500) return build('VALIDATION_FAILED', message);
  return build('INTERNAL');
}

/** The status carried by an Express / body-parser error (`status` or `statusCode`), or null. */
function expressStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { status?: unknown; statusCode?: unknown };
  const status = record.status ?? record.statusCode;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : null;
}

/**
 * A multipart limit multer refused (too many files / fields / parts, a long field, a big file):
 * the problem names the limit (`LIMIT_FIELD_COUNT`...) and the field, so the 400 / 413 says what to fix.
 */
function withMultipartLimit(body: ProblemDetails, error: unknown): ProblemDetails {
  const cause = error instanceof Error ? (error.cause as { code?: unknown; field?: unknown } | undefined) : undefined;
  if (typeof cause?.code !== 'string' || !cause.code.startsWith('LIMIT_')) return body;
  const path = typeof cause.field === 'string' ? cause.field : '';
  return { ...body, errors: [{ path, message: body.detail ?? body.title, code: cause.code }] };
}

/** Only the errors of packages/domain: callers without the module tables (unit tests). */
const DOMAIN_PACKAGE_ONLY = new DomainProblems();

/**
 * A typed business error as its problem: the table names the problem code, the field and the rule, and whether the
 * client is told to come back later. The rule is always named (errors[0].code): the UI branches on it.
 */
function fromDomainError(error: DomainError, problems: DomainProblems): Translated {
  const rule = problems.ruleFor(error.code);
  if (rule.problem === 'INTERNAL') return { body: build('INTERNAL'), serverFault: true };
  const path = valueOf(rule.field, error) ?? '';
  const code = valueOf(rule.rule, error) ?? error.code;
  const body = { ...build(rule.problem, error.message, [{ path, message: error.message, code }]), ...rule.extend?.(error) };
  const retryAfterSeconds = valueOf(rule.retryAfterSeconds, error);
  return { body, serverFault: false, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) };
}

/**
 * The one place errors become problem+json. A server fault never leaks its message: the client gets the generic
 * INTERNAL problem and the request id; the cause goes to the log.
 */
export function toProblem(error: unknown, problems: DomainProblems = DOMAIN_PACKAGE_ONLY): Translated {
  if (isPoolTimeout(error)) {
    const busy = busyProblem('The server is busy. Try again in a few seconds.');
    return { body: build(busy.code, busy.detail, busy.errors), serverFault: false, retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS };
  }
  if (error instanceof ProblemException)
    return {
      body: build(error.code, error.detail, error.errors),
      serverFault: error.code === 'INTERNAL',
    };
  if (error instanceof DomainError) return fromDomainError(error, problems);
  if (error instanceof ImportLimitError)
    return {
      body: build('IMPORT_FILE_INVALID', error.message, [
        { path: 'file', message: error.message, code: error.code },
      ]),
      serverFault: false,
    };
  if (error instanceof ZodError)
    return {
      body: build('VALIDATION_FAILED', undefined, fieldProblems(error)),
      serverFault: false,
    };
  const status = error instanceof HttpException ? error.getStatus() : expressStatus(error);
  if (status !== null) {
    const message = error instanceof Error ? error.message : 'Request failed.';
    const body = withMultipartLimit(fromHttpStatus(status, message), error);
    return { body, serverFault: body.status >= 500 };
  }
  return { body: build('INTERNAL'), serverFault: true };
}
