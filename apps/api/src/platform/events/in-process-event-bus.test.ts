import { describe, expect, it, vi } from 'vitest';
import { FixedClock } from '../clock';
import { defineEvent } from './domain-event';
import { InProcessEventBus } from './in-process-event-bus';

type FilePayload = { readonly fileId: string; readonly rows: number };
const FileSynced = defineEvent<FilePayload>('importing.FileSynced');
const Other = defineEvent<{ readonly id: string }>('reporting.OtherThing');

const setup = () => {
  const failures: string[] = [];
  const bus = new InProcessEventBus(new FixedClock(new Date('2026-10-19T08:00:00Z')), {
    handlerFailed: (name) => failures.push(name),
  });
  return { bus, failures };
};

describe('defineEvent', () => {
  it('accepts <module>.<PastTenseName> and integrations/<system>.<Name>', () => {
    expect(defineEvent('importing.LogSynced').name).toBe('importing.LogSynced');
    expect(defineEvent('integrations/sharepoint.SourceFileChanged').name).toBe(
      'integrations/sharepoint.SourceFileChanged',
    );
  });

  it('rejects names that do not say which module publishes them', () => {
    expect(() => defineEvent('LogSynced')).toThrow(TypeError);
    expect(() => defineEvent('importing.logSynced')).toThrow(TypeError);
  });
});

describe('InProcessEventBus', () => {
  it('delivers the payload in an envelope to every subscriber of that event only', async () => {
    const { bus } = setup();
    const first = vi.fn();
    const second = vi.fn();
    const other = vi.fn();
    bus.subscribe(FileSynced, first);
    bus.subscribe(FileSynced, second);
    bus.subscribe(Other, other);

    await bus.publish(FileSynced, { fileId: 'f1', rows: 51 });

    expect(first).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'importing.FileSynced',
        occurredAt: '2026-10-19T08:00:00.000Z',
        payload: { fileId: 'f1', rows: 51 },
        eventId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      }),
    );
    expect(second).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it('isolates a failing handler: the others still run and the publisher does not fail', async () => {
    const { bus, failures } = setup();
    const after = vi.fn();
    bus.subscribe(FileSynced, () => {
      throw new Error('boom');
    });
    bus.subscribe(FileSynced, after);

    await expect(bus.publish(FileSynced, { fileId: 'f1', rows: 1 })).resolves.toBeUndefined();
    expect(after).toHaveBeenCalledTimes(1);
    expect(failures).toEqual(['importing.FileSynced']);
  });

  it('publishOrFail runs every handler, then passes the failure on, so the publisher can repeat the announcement', async () => {
    const { bus, failures } = setup();
    const after = vi.fn();
    const broken = bus.subscribe(FileSynced, () => Promise.reject(new Error('queue down')));
    bus.subscribe(FileSynced, after);

    await expect(bus.publishOrFail(FileSynced, { fileId: 'f1', rows: 1 })).rejects.toThrow('queue down');
    expect(after).toHaveBeenCalledTimes(1);
    expect(failures).toEqual(['importing.FileSynced']);
    broken();
    await expect(bus.publishOrFail(FileSynced, { fileId: 'f1', rows: 1 })).resolves.toBeUndefined();
  });

  it('waits for async handlers in subscription order', async () => {
    const { bus } = setup();
    const order: string[] = [];
    bus.subscribe(FileSynced, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push('slow');
    });
    bus.subscribe(FileSynced, () => {
      order.push('fast');
    });
    await bus.publish(FileSynced, { fileId: 'f1', rows: 1 });
    expect(order).toEqual(['slow', 'fast']);
  });

  it('gives handlers a copy, so a handler cannot change what the publisher holds', async () => {
    const { bus } = setup();
    const payload = { fileId: 'f1', rows: 1 };
    bus.subscribe(FileSynced, (event) => {
      expect(Object.isFrozen(event)).toBe(true);
      expect(event.payload).not.toBe(payload);
    });
    await bus.publish(FileSynced, payload);
  });

  it('stops delivering after unsubscribe', async () => {
    const { bus } = setup();
    const handler = vi.fn();
    const unsubscribe = bus.subscribe(FileSynced, handler);
    unsubscribe();
    await bus.publish(FileSynced, { fileId: 'f1', rows: 1 });
    expect(handler).not.toHaveBeenCalled();
  });
});
