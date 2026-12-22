import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConcurrencyGate, GateFullError } from './concurrency-gate';

/** D68: at most N heavy requests at once per process, a short bounded queue, then an immediate refusal. */

const gate = (maxConcurrent = 2, maxQueued = 1, queueTimeoutMs = 1000) => new ConcurrencyGate({ maxConcurrent, maxQueued, queueTimeoutMs });
const settle = () => new Promise((resolve) => setImmediate(resolve));

afterEach(() => {
  vi.useRealTimers();
});

describe('ConcurrencyGate', () => {
  it('lets maxConcurrent in at once, queues maxQueued, refuses the next one at once (QUEUE_FULL)', async () => {
    const g = gate(2, 1);
    await g.acquire();
    await g.acquire();
    const queued = g.acquire();
    await expect(g.acquire()).rejects.toEqual(new GateFullError('QUEUE_FULL'));
    expect(g.load).toEqual({ running: 2, waiting: 1 });
    void queued;
  });

  it('a released slot goes to the oldest waiter; running never exceeds the cap', async () => {
    const g = gate(1, 2);
    const first = await g.acquire();
    const order: string[] = [];
    const a = g.acquire().then((release) => (order.push('a'), release));
    const b = g.acquire().then((release) => (order.push('b'), release));
    first();
    const releaseA = await a;
    await settle();
    expect(order).toEqual(['a']);
    expect(g.load).toEqual({ running: 1, waiting: 1 });
    releaseA();
    (await b)();
    expect(order).toEqual(['a', 'b']);
    expect(g.load).toEqual({ running: 0, waiting: 0 });
  });

  it('releasing twice gives back one slot only', async () => {
    const g = gate(1, 0);
    const release = await g.acquire();
    release();
    release();
    await g.acquire();
    await expect(g.acquire()).rejects.toBeInstanceOf(GateFullError);
  });

  it('a waiter that waits longer than queueTimeoutMs is refused (WAIT_TIMED_OUT) and leaves the queue', async () => {
    vi.useFakeTimers();
    const g = gate(1, 1, 500);
    const held = await g.acquire();
    const waiting = g.acquire();
    // Caught at once, so the refusal that comes while the clock moves is not an unhandled rejection.
    const outcome = waiting.then(() => 'admitted', (error: unknown) => error);
    await vi.advanceTimersByTimeAsync(501);
    expect(await outcome).toEqual(new GateFullError('WAIT_TIMED_OUT'));
    expect(g.load).toEqual({ running: 1, waiting: 0 });
    held();
    expect(g.load).toEqual({ running: 0, waiting: 0 });
  });
});
