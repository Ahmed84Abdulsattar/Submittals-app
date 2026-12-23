import { ProblemException } from '../../../common';
import type { PasswordHasher } from '../application';

/** Concurrent argon2 runs per process: each takes 19 MiB and a CPU core for ~50 ms (security review H1b). */
export const MAX_CONCURRENT_HASHES = 4;
/** Waiting callers beyond this are refused at once instead of queueing memory and time. */
export const MAX_WAITING_HASHES = 50;

/** A counting semaphore with a bounded queue; `acquire` resolves with a release function, or null when the queue is full. */
export class BoundedSemaphore {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly permits: number,
    private readonly maxWaiting: number,
  ) {}

  acquire(): Promise<(() => void) | null> {
    if (this.active < this.permits) {
      this.active += 1;
      return Promise.resolve(this.releaser());
    }
    if (this.waiting.length >= this.maxWaiting) return Promise.resolve(null);
    return new Promise((resolve) => this.waiting.push(() => resolve(this.releaser())));
  }

  get load(): { readonly active: number; readonly waiting: number } {
    return { active: this.active, waiting: this.waiting.length };
  }

  private releaser(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      if (next === undefined) this.active -= 1;
      else next(); // the permit passes straight to the next caller
    };
  }
}

/**
 * Wraps the argon2 hasher so at most MAX_CONCURRENT_HASHES run at once (sign-in floods cannot exhaust memory or CPU);
 * with MAX_WAITING_HASHES already waiting, the call is refused with 429 TOO_MANY_REQUESTS (the server is busy).
 */
export class ThrottledPasswordHasher implements PasswordHasher {
  constructor(
    private readonly inner: PasswordHasher,
    private readonly gate = new BoundedSemaphore(MAX_CONCURRENT_HASHES, MAX_WAITING_HASHES),
  ) {}

  hash(password: string): Promise<string> {
    return this.limited(() => this.inner.hash(password));
  }

  verify(password: string, hash: string): Promise<boolean> {
    return this.limited(() => this.inner.verify(password, hash));
  }

  /** Not gated: the dummy hash is made once and cached, so an unknown address queues once (for verify), as a known one. */
  dummyHash(): Promise<string> {
    return this.inner.dummyHash();
  }

  private async limited<T>(work: () => Promise<T>): Promise<T> {
    const release = await this.gate.acquire();
    if (release === null)
      throw new ProblemException('TOO_MANY_REQUESTS', 'The server is busy signing in other users. Try again in a moment.');
    try {
      return await work();
    } finally {
      release();
    }
  }
}
