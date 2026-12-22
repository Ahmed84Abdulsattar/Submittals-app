/** One finished attempt of a job: what its single log line carries. */
export interface JobRun {
  readonly job: string;
  readonly jobId: string;
  /** 0 on the first attempt. */
  readonly retryCount: number;
  /** How long the handler ran. */
  readonly ms: number;
}

/** One failed attempt of a job (it is retried while the job has retries left). */
export interface JobFailure extends JobRun {
  readonly error: unknown;
}

/** The fields of the log line of an attempt that completed. */
export function jobDoneFields({ job, jobId, retryCount, ms }: JobRun): Readonly<Record<string, unknown>> {
  return { msg: `Job ${job} completed`, job, jobId, retryCount, ms, outcome: 'completed' };
}

/**
 * The fields of the log line of a failed attempt. `cause` is named apart because a stack leaves it out, and for a failed
 * network call it is the only part that says why ("fetch failed" alone does not).
 */
export function jobFailureFields({ job, jobId, retryCount, ms, error }: JobFailure): Readonly<Record<string, unknown>> {
  const err = error instanceof Error ? error : new Error(String(error));
  const cause = err.cause instanceof Error ? err.cause.message : undefined;
  return {
    msg: `Job ${job} failed: ${err.message}`,
    job,
    jobId,
    retryCount,
    ms,
    outcome: 'failed',
    stack: err.stack,
    ...(cause === undefined ? {} : { cause }),
  };
}
