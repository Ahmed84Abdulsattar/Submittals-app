import { DomainError } from '@innovo/domain';

/** Why an import failed, as the log and the FAILED run tell it. */
export interface FailureCause {
  /** The domain rule (e.g. PROJECT_ARCHIVED), the database error code (e.g. P2002), or INTERNAL. */
  readonly code: string;
  readonly message: string;
  /** A server fault (not a business rule): logged as an error with its stack; its text never reaches the client. */
  readonly fault: boolean;
}

const codeOf = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const { code } = error as { code: unknown };
  return typeof code === 'string' && code !== '' ? code : null;
};

export function causeOf(error: unknown): FailureCause {
  if (error instanceof DomainError) return { code: error.code, message: error.message, fault: false };
  const message = error instanceof Error ? error.message : String(error);
  return { code: codeOf(error) ?? 'INTERNAL', message, fault: true };
}

/** The reason stored on the FAILED run (shown in the Files page and the import panel): the rule's words, or the fault's code. */
export function failedRunMessage(cause: FailureCause): string {
  if (!cause.fault) return `The import was refused: ${cause.message} The last good data is unchanged.`;
  return `The import failed on the server (${cause.code}); the last good data is unchanged. The server log has the details.`;
}

/** One log line: which file, which project and log, and the cause. */
export function failureLogLine(what: string, cause: FailureCause): string {
  return `${what} failed: ${cause.code}: ${cause.message}`;
}
