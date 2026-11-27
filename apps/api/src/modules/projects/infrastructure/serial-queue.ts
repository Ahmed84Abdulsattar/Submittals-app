/**
 * A one-slot queue: jobs run one at a time in arrival order; a failed job does not stop the next. Used to keep at most
 * one photo decode in memory at once (ADR-0016) on a small on-premise server.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(job: () => Promise<T>): Promise<T> {
    const result = this.tail.then(job);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
