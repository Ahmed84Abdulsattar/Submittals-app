import { describe, expect, it } from 'vitest';
import { ProblemException } from '../../../common';
import type { PasswordHasher } from '../application';
import { BoundedSemaphore, ThrottledPasswordHasher } from './throttled-hasher';

/** A hasher whose calls stay open until released, counting how many run at once. */
function slowHasher() {
  const pending: (() => void)[] = [];
  let running = 0;
  let peak = 0;
  const run = <T>(value: T): Promise<T> =>
    new Promise<T>((resolve) => {
      running += 1;
      peak = Math.max(peak, running);
      pending.push(() => {
        running -= 1;
        resolve(value);
      });
    });
  const hasher: PasswordHasher = { hash: () => run('h'), verify: () => run(true), dummyHash: () => run('d') };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { hasher, pending, peak: () => peak, tick };
}

describe('argon2 concurrency cap (security review H1b)', () => {
  it('runs at most N at once and hands the permit to the next caller', async () => {
    const slow = slowHasher();
    const hasher = new ThrottledPasswordHasher(slow.hasher, new BoundedSemaphore(2, 10));
    const calls = Array.from({ length: 5 }, () => hasher.verify('pw', 'hash'));
    await slow.tick();
    expect(slow.pending).toHaveLength(2);
    while (slow.pending.length > 0) {
      slow.pending.shift()?.();
      await slow.tick();
    }
    expect(await Promise.all(calls)).toEqual([true, true, true, true, true]);
    expect(slow.peak()).toBe(2);
  });

  it('hands out the cached dummy hash without the gate, so an unknown address queues once (verify), like a known one', async () => {
    const slow = slowHasher();
    const hasher = new ThrottledPasswordHasher({ ...slow.hasher, dummyHash: () => Promise.resolve('d') }, new BoundedSemaphore(1, 0));
    const busy = hasher.verify('pw', 'hash');
    await slow.tick();
    await expect(hasher.dummyHash()).resolves.toBe('d');
    slow.pending.shift()?.();
    await busy;
  });

  it('refuses with 429 TOO_MANY_REQUESTS when the queue is full', async () => {
    const slow = slowHasher();
    const hasher = new ThrottledPasswordHasher(slow.hasher, new BoundedSemaphore(1, 1));
    const first = hasher.hash('a');
    const second = hasher.hash('b');
    const refused = hasher.hash('c').catch((error: unknown) => error);
    const error = await refused;
    expect(error).toBeInstanceOf(ProblemException);
    expect((error as ProblemException).code).toBe('TOO_MANY_REQUESTS');
    slow.pending.shift()?.();
    await slow.tick();
    slow.pending.shift()?.();
    expect(await Promise.all([first, second])).toEqual(['h', 'h']);
  });

  it('releases the permit when the hasher fails', async () => {
    const gate = new BoundedSemaphore(1, 0);
    const failing: PasswordHasher = {
      hash: () => Promise.reject(new Error('boom')),
      verify: () => Promise.resolve(false),
      dummyHash: () => Promise.resolve('d'),
    };
    const hasher = new ThrottledPasswordHasher(failing, gate);
    await expect(hasher.hash('x')).rejects.toThrow('boom');
    expect(gate.load).toEqual({ active: 0, waiting: 0 });
    expect(await hasher.verify('x', 'y')).toBe(false);
  });
});
