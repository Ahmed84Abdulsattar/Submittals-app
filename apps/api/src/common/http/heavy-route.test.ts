import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, Subject, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ProblemException } from '../problem/problem.exception';
import { toProblem } from '../problem/to-problem';
import { ConcurrencyGate } from './concurrency-gate';
import { BUSY_RETRY_AFTER_SECONDS, HeavyExportInterceptor, HeavyRouteInterceptor } from './heavy-route';

/** D68: the heavy portfolio routes go through the process-wide gate; beyond it 503 SERVICE_BUSY + Retry-After. */

function contextWithHeaders() {
  const headers: Record<string, string> = {};
  const response = { setHeader: (name: string, value: string) => (headers[name] = value) };
  const context = { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ExecutionContext;
  return { headers, context };
}

const handler = <T>(value: T): CallHandler => ({ handle: () => of(value) });

describe('HeavyRouteInterceptor', () => {
  it('runs the handler inside a slot and gives the slot back when it is done', async () => {
    const gate = new ConcurrencyGate({ maxConcurrent: 1, maxQueued: 0, queueTimeoutMs: 1000 });
    const { context } = contextWithHeaders();
    const interceptor = new HeavyRouteInterceptor(gate);
    expect(await lastValueFrom(interceptor.intercept(context, handler('kpis')))).toBe('kpis');
    expect(gate.load).toEqual({ running: 0, waiting: 0 });
  });

  it('gives the slot back when the handler fails, and passes the error on', async () => {
    const gate = new ConcurrencyGate({ maxConcurrent: 1, maxQueued: 0, queueTimeoutMs: 1000 });
    const { context } = contextWithHeaders();
    const failing: CallHandler = { handle: () => throwError(() => new TypeError('boom')) };
    await expect(lastValueFrom(new HeavyRouteInterceptor(gate).intercept(context, failing))).rejects.toThrow('boom');
    expect(gate.load).toEqual({ running: 0, waiting: 0 });
  });

  it('a full gate answers 503 SERVICE_BUSY with Retry-After, without running the handler', async () => {
    const gate = new ConcurrencyGate({ maxConcurrent: 1, maxQueued: 0, queueTimeoutMs: 1000 });
    const busy = new Subject<string>();
    const interceptor = new HeavyRouteInterceptor(gate);
    const running = lastValueFrom(interceptor.intercept(contextWithHeaders().context, { handle: () => busy }));
    await new Promise((resolve) => setImmediate(resolve));
    const { headers, context } = contextWithHeaders();
    let ran = false;
    const refused = lastValueFrom(interceptor.intercept(context, { handle: () => ((ran = true), of('x')) }));
    const error = await refused.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProblemException);
    expect(toProblem(error).body).toMatchObject({ status: 503, code: 'SERVICE_BUSY', title: 'The server is busy' });
    expect(headers['Retry-After']).toBe(String(BUSY_RETRY_AFTER_SECONDS));
    expect(ran).toBe(false);
    busy.next('done');
    busy.complete();
    expect(await running).toBe('done');
    expect(gate.load).toEqual({ running: 0, waiting: 0 });
  });
});

describe('HeavyExportInterceptor (D68: one portfolio export at a time per process)', () => {
  const exportGate = () => new ConcurrencyGate({ maxConcurrent: 1, maxQueued: 0, queueTimeoutMs: 1000 });

  it('a second export while one is prepared: 503 SERVICE_BUSY with Retry-After; the first still completes', async () => {
    const exports = exportGate();
    const portfolio = new ConcurrencyGate({ maxConcurrent: 2, maxQueued: 0, queueTimeoutMs: 1000 });
    const busy = new Subject<string>();
    // As @HeavyExportRoute(): the export gate first, then the portfolio gate.
    const chain = (context: ExecutionContext, inner: CallHandler) =>
      new HeavyExportInterceptor(exports).intercept(context, { handle: () => new HeavyRouteInterceptor(portfolio).intercept(context, inner) });
    const first = lastValueFrom(chain(contextWithHeaders().context, { handle: () => busy }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(exports.load.running).toBe(1);
    expect(portfolio.load.running).toBe(1);
    const { headers, context } = contextWithHeaders();
    const error = await lastValueFrom(chain(context, handler('xlsx'))).catch((e: unknown) => e);
    expect(toProblem(error).body).toMatchObject({ status: 503, code: 'SERVICE_BUSY' });
    expect(headers['Retry-After']).toBe(String(BUSY_RETRY_AFTER_SECONDS));
    expect(portfolio.load.running).toBe(1);
    busy.next('file');
    busy.complete();
    expect(await first).toBe('file');
    expect([exports.load, portfolio.load]).toEqual([{ running: 0, waiting: 0 }, { running: 0, waiting: 0 }]);
  });

  it('a queued export is served when the slot frees within the wait', async () => {
    const exports = new ConcurrencyGate({ maxConcurrent: 1, maxQueued: 1, queueTimeoutMs: 1000 });
    const busy = new Subject<string>();
    const interceptor = new HeavyExportInterceptor(exports);
    const first = lastValueFrom(interceptor.intercept(contextWithHeaders().context, { handle: () => busy }));
    await new Promise((resolve) => setImmediate(resolve));
    const second = lastValueFrom(interceptor.intercept(contextWithHeaders().context, handler('second')));
    expect(exports.load).toEqual({ running: 1, waiting: 1 });
    busy.next('first');
    busy.complete();
    expect([await first, await second]).toEqual(['first', 'second']);
  });
});

describe('toProblem: a connection pool that stayed busy (Prisma P2028)', () => {
  it('is a 503 SERVICE_BUSY with Retry-After, not a 500 server fault', () => {
    const error = Object.assign(new Error('Unable to start a transaction in the given time.'), { code: 'P2028' });
    const translated = toProblem(error);
    expect(translated).toMatchObject({ serverFault: false, retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS });
    expect(translated.body).toMatchObject({ status: 503, code: 'SERVICE_BUSY' });
    expect(toProblem(Object.assign(new Error('other'), { code: 'P2002' })).body.code).not.toBe('SERVICE_BUSY');
  });

  it('other P2028 causes (an expired or closed transaction) stay a 500 server fault', () => {
    const expired = Object.assign(new Error('Transaction already closed: the timeout for this transaction was 5000 ms.'), { code: 'P2028' });
    expect(toProblem(expired)).toMatchObject({ serverFault: true, body: { status: 500, code: 'INTERNAL' } });
    expect(toProblem(expired).retryAfterSeconds).toBeUndefined();
  });
});
