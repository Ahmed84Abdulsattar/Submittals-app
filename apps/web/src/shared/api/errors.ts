import { problemReason, type ProblemCode, type ProblemDetails, type ProblemReason } from '@innovo/contracts';

/** Typed errors raised by the API layer. Screens branch on these, never on message text. */

/** Rule code (`errors[0].code`) of a write whose CSRF token no longer matches the session (apps/api request-checks). */
export const CSRF_TOKEN_INVALID = 'CSRF_TOKEN_INVALID';
/** What the user reads when the session ended (expired, or its CSRF token is no longer valid). */
export const SESSION_ENDED_MESSAGE = 'Your session has ended. Please sign in again.';

/** Problem code of a capacity guard (503 with Retry-After): the API is up but turns work away for a moment. */
export const SERVICE_BUSY = 'SERVICE_BUSY' satisfies ProblemCode;
/** What the user reads for SERVICE_BUSY, wherever an API failure is shown generically. */
export const SERVICE_BUSY_MESSAGE = 'The server is busy. Try again in a moment.';

/** The API answered with a non-2xx status. `problem` is the RFC 7807 body when the server sent one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly problem: ProblemDetails | null = null,
    /** The API's `x-request-id` of this answer (the same id is in the API log): the reference a user can quote. */
    readonly requestId: string | null = null,
  ) {
    super(
      problem
        ? [problem.title, problem.detail].filter(Boolean).join(': ')
        : `API request to ${path} failed with status ${status}.`,
    );
    this.name = 'ApiError';
  }

  /** Stable machine code (e.g. `NOT_FOUND`, `VALIDATION_FAILED`), or null for a non-problem answer. */
  get code(): ProblemDetails['code'] | null {
    return this.problem?.code ?? null;
  }

  /**
   * What the UI tells the user: the specific rule id (`errors[0].code`, e.g. PROJECT_ARCHIVED) and the human sentence the
   * server sent. A non-problem answer still gets a sentence with the status, never an empty text.
   */
  get reason(): ProblemReason {
    if (isServiceBusy(this)) return { code: SERVICE_BUSY, message: SERVICE_BUSY_MESSAGE };
    if (this.problem !== null) {
      const reason = problemReason(this.problem);
      return reason.code === CSRF_TOKEN_INVALID
        ? { ...reason, message: SESSION_ENDED_MESSAGE }
        : reason;
    }
    return {
      code: `HTTP_${this.status}`,
      message: `The server answered ${this.status}. Please try again.`,
    };
  }
}

/** The operation is not available in the current API mode (e.g. live mode before the backend exists). */
export class NotImplementedError extends Error {
  readonly code = 'NOT_IMPLEMENTED';

  constructor(readonly operation: string) {
    super(`${operation} is not implemented in this API mode yet.`);
    this.name = 'NotImplementedError';
  }
}

/**
 * The browser cannot run the mock API (no secure context, or no service worker support).
 * The app shell shows `reason`-specific guidance instead of a blank screen.
 */
export class MockApiUnavailableError extends Error {
  readonly code = 'MOCK_API_UNAVAILABLE';

  constructor(readonly reason: 'INSECURE_CONTEXT' | 'NO_SERVICE_WORKER' | 'START_FAILED') {
    super(
      reason === 'INSECURE_CONTEXT'
        ? 'The demo data service needs a secure context: open the app over https:// or http://localhost.'
        : reason === 'NO_SERVICE_WORKER'
          ? 'This browser does not support service workers, which the demo data service needs.'
          : 'The demo data service could not be started.',
    );
    this.name = 'MockApiUnavailableError';
  }
}

/** An environment variable has a value the app does not understand. */
export class InvalidConfigError extends Error {
  constructor(
    readonly variable: string,
    readonly value: string,
  ) {
    super(`${variable} has an unsupported value "${value}".`);
    this.name = 'InvalidConfigError';
  }
}

/** Statuses the web server's /api forwarder (or a gateway in front of it) answers when the API itself is not there. */
const UNREACHABLE_STATUSES = new Set([502, 503, 504]);

/**
 * True when the API could not be reached at all: the browser's fetch failed (network down, server gone) or the web
 * server answered 502 / 503 / 504 for it. Screens show "server unavailable" instead of a generic failure.
 */
export function isApiUnreachable(error: unknown): boolean {
  if (error instanceof ApiError) return UNREACHABLE_STATUSES.has(error.status) && !isServiceBusy(error);
  return error instanceof TypeError;
}

/**
 * True for the API's SERVICE_BUSY answer (503 with a problem body): the server is there but busy, so screens say
 * "busy, try again in a moment" instead of "cannot reach the server".
 */
export function isServiceBusy(error: unknown): boolean {
  return error instanceof ApiError && error.code === SERVICE_BUSY;
}

/** The busy sentence for a SERVICE_BUSY error, else undefined (the screen keeps its own message). */
export function busyMessageOf(error: unknown): string | undefined {
  return isServiceBusy(error) ? SERVICE_BUSY_MESSAGE : undefined;
}
