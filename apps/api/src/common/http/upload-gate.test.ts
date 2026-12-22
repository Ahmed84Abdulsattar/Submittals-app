import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Subject, firstValueFrom, lastValueFrom, type Observable } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ProblemException } from '../problem/problem.exception';
import { UPLOAD_MAX_CONCURRENT, UploadGate, UploadSlots } from './upload-gate';

let users = 0;
/** The request of a signed-in user (a new one unless `userId` is given), as the auth guard leaves it. */
function contextWith(setHeader: (name: string, value: string) => void, userId = `user-${++users}`): ExecutionContext {
  const request = { auth: { user: { id: userId } } };
  return { switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ setHeader }) }) } as unknown as ExecutionContext;
}

/** Runs `handler` through `interceptor` to its end. */
const run = (interceptor: ReturnType<typeof UploadGate>, handler: CallHandler, userId?: string) =>
  lastValueFrom(interceptor.intercept(contextWith(vi.fn(), userId), handler) as Observable<string>);

function finish(...handlers: readonly { readonly done: Subject<string> }[]): void {
  for (const h of handlers) {
    h.done.next('ok');
    h.done.complete();
  }
}

/** A handler that runs (multer + controller) until `done` emits. */
function slowHandler(): { readonly handler: CallHandler; readonly done: Subject<string>; readonly started: () => boolean } {
  const done = new Subject<string>();
  let started = false;
  const handler: CallHandler = {
    handle: (): Observable<string> => {
      started = true;
      return done.asObservable();
    },
  };
  return { handler, done, started: () => started };
}

describe('UploadGate', () => {
  it('lets three uploads run, answers the fourth 503 SERVICE_BUSY with Retry-After before its body is read', async () => {
    const gate = new UploadSlots(UPLOAD_MAX_CONCURRENT);
    const interceptor = UploadGate(gate);
    const running = Array.from({ length: 3 }, () => slowHandler());
    const results = running.map((r) => lastValueFrom(interceptor.intercept(contextWith(vi.fn()), r.handler) as Observable<string>));
    await vi.waitFor(() => expect(running.every((r) => r.started())).toBe(true));

    const setHeader = vi.fn();
    const fourth = slowHandler();
    const refused = firstValueFrom(interceptor.intercept(contextWith(setHeader), fourth.handler) as Observable<string>);
    await expect(refused).rejects.toBeInstanceOf(ProblemException);
    await expect(refused).rejects.toMatchObject({ code: 'SERVICE_BUSY' });
    expect(setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    expect(fourth.started()).toBe(false);

    // A finished upload gives its slot back.
    running[0]?.done.next('ok');
    running[0]?.done.complete();
    await results[0];
    const next = slowHandler();
    const accepted = lastValueFrom(interceptor.intercept(contextWith(vi.fn()), next.handler) as Observable<string>);
    await vi.waitFor(() => expect(next.started()).toBe(true));
    for (const r of [...running.slice(1), next]) {
      r.done.next('ok');
      r.done.complete();
    }
    await Promise.all([...results.slice(1), accepted]);
    expect(gate.load).toEqual({ running: 0, waiting: 0 });
  });

  it('gives one user one slot: their second upload answers 503 at once while another user is accepted', async () => {
    const interceptor = UploadGate(new UploadSlots(UPLOAD_MAX_CONCURRENT));
    const first = slowHandler();
    const running = run(interceptor, first.handler, 'user-a');
    await vi.waitFor(() => expect(first.started()).toBe(true));
    const setHeader = vi.fn();
    const again = slowHandler();
    const refused = firstValueFrom(interceptor.intercept(contextWith(setHeader, 'user-a'), again.handler) as Observable<string>);
    await expect(refused).rejects.toMatchObject({ code: 'SERVICE_BUSY' });
    expect(setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    expect(again.started()).toBe(false);
    const other = slowHandler();
    const accepted = run(interceptor, other.handler, 'user-b');
    await vi.waitFor(() => expect(other.started()).toBe(true));
    finish(first, other);
    await Promise.all([running, accepted]);
    // Done: user A uploads again.
    const later = slowHandler();
    const next = run(interceptor, later.handler, 'user-a');
    await vi.waitFor(() => expect(later.started()).toBe(true));
    finish(later);
    await next;
  });

  it('keeps log uploads apart: with every attachment slot held, a log upload still gets a slot', async () => {
    const files = new UploadSlots(UPLOAD_MAX_CONCURRENT);
    const workbooks = new UploadSlots(UPLOAD_MAX_CONCURRENT);
    const attachments = Array.from({ length: UPLOAD_MAX_CONCURRENT }, () => slowHandler());
    const held = attachments.map((a) => run(UploadGate(files), a.handler));
    await vi.waitFor(() => expect(files.load.running).toBe(UPLOAD_MAX_CONCURRENT));
    await expect(run(UploadGate(files), slowHandler().handler)).rejects.toMatchObject({ code: 'SERVICE_BUSY' });
    const log = slowHandler();
    const imported = run(UploadGate(workbooks), log.handler);
    await vi.waitFor(() => expect(log.started()).toBe(true));
    finish(...attachments, log);
    await Promise.all([...held, imported]);
    expect([files.load.running, workbooks.load.running]).toEqual([0, 0]);
  });
});
