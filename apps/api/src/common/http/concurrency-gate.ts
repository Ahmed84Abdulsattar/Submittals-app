/**
 * A counting semaphore with a bounded wait queue (D68): at most `maxConcurrent` holders at once, at most `maxQueued`
 * waiting, each waiting at most `queueTimeoutMs`. Beyond that `acquire` refuses at once (`GateFullError`) instead of
 * piling more work onto a busy process. Per process: each API replica has its own gate. Pure: no framework imports.
 */

export interface GateLimits {
  readonly maxConcurrent: number;
  readonly maxQueued: number;
  readonly queueTimeoutMs: number;
}

/** The gate refused: the queue is full, or the wait ran out. */
export class GateFullError extends Error {
  constructor(readonly reason: 'QUEUE_FULL' | 'WAIT_TIMED_OUT') {
    super(reason === 'QUEUE_FULL' ? 'Too many requests of this kind are waiting.' : 'Waited too long for a free slot.');
    this.name = 'GateFullError';
  }
}

/** Gives the slot back; calling it more than once has no effect. */
export type Release = () => void;

interface Waiter {
  readonly grant: (release: Release) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export class ConcurrencyGate {
  private running = 0;
  private readonly waiting: Waiter[] = [];

  constructor(private readonly limits: GateLimits) {}

  /** Holders now and requests waiting now (logs, tests). */
  get load(): { readonly running: number; readonly waiting: number } {
    return { running: this.running, waiting: this.waiting.length };
  }

  acquire(): Promise<Release> {
    if (this.running < this.limits.maxConcurrent) {
      this.running += 1;
      return Promise.resolve(this.releaser());
    }
    if (this.waiting.length >= this.limits.maxQueued) return Promise.reject(new GateFullError('QUEUE_FULL'));
    return new Promise<Release>((resolve, reject) => {
      const waiter: Waiter = {
        grant: resolve,
        timer: setTimeout(() => {
          const at = this.waiting.indexOf(waiter);
          if (at >= 0) this.waiting.splice(at, 1);
          reject(new GateFullError('WAIT_TIMED_OUT'));
        }, this.limits.queueTimeoutMs),
      };
      this.waiting.push(waiter);
    });
  }

  /** The slot passes straight to the oldest waiter, so `running` never drops below what is in use. */
  private releaser(): Release {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      if (next === undefined) {
        this.running -= 1;
        return;
      }
      clearTimeout(next.timer);
      next.grant(this.releaser());
    };
  }
}
