/** One failed attempt of a job (it is retried while the job has retries left). */
export interface JobFailure {
  readonly job: string;
  readonly jobId: string;
  /** 0 on the first attempt. */
  readonly retryCount: number;
  readonly error: unknown;
}

/**
 * The fields of the log line of a failed attempt. `cause` is named apart because a stack leaves it out, and for a failed
 * network call it is the only part that says why ("fetch failed" alone does not).
 */
export function jobFailureFields({ job, jobId, retryCount, error }: JobFailure): Readonly<Record<string, unknown>> {
  const err = error instanceof Error ? error : new Error(String(error));
  const cause = err.cause instanceof Error ? err.cause.message : undefined;
  return { msg: `Job ${job} failed: ${err.message}`, job, jobId, retryCount, stack: err.stack, ...(cause === undefined ? {} : { cause }) };
}
