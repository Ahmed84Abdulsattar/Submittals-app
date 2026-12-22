import { describe, expect, it } from 'vitest';
import { actorContext, actorContextMiddleware } from './actor-context';

describe('actorContext (ADR-0019)', () => {
  it('is none outside any flow and auth at the start of a request', () => {
    expect(actorContext.current()).toEqual({ kind: 'none' });
    actorContext.runRequest(() => expect(actorContext.current()).toEqual({ kind: 'auth' }));
  });

  it('binds the user for the rest of the request, across awaits', async () => {
    await actorContext.runRequest(async () => {
      actorContext.bindUser('u1', 'VIEWER');
      await new Promise((resolve) => setTimeout(resolve, 1));
      expect(actorContext.current()).toEqual({ kind: 'user', userId: 'u1', role: 'VIEWER' });
    });
    expect(actorContext.current()).toEqual({ kind: 'none' });
  });

  it('keeps concurrent requests apart', async () => {
    const seen = await Promise.all(
      ['a', 'b', 'c'].map((id) =>
        actorContext.runRequest(async () => {
          actorContext.bindUser(id, 'ENGINEER');
          await new Promise((resolve) => setTimeout(resolve, 5));
          return actorContext.current();
        }),
      ),
    );
    expect(seen.map((actor) => (actor.kind === 'user' ? actor.userId : actor.kind))).toEqual(['a', 'b', 'c']);
  });

  it('runs system work with the caller user id and leaves the caller unchanged', () => {
    actorContext.runRequest(() => {
      actorContext.bindUser('u1', 'ENGINEER');
      actorContext.runAsSystem(() => expect(actorContext.current()).toEqual({ kind: 'system', userId: 'u1' }));
      expect(actorContext.current()).toMatchObject({ kind: 'user' });
    });
    actorContext.runAsSystem(() => expect(actorContext.current()).toEqual({ kind: 'system', userId: null }));
  });

  it('carries the request id set before it through the request, across awaits and into system work', async () => {
    expect(actorContext.trace()).toEqual({});
    await new Promise<void>((done) => {
      actorContextMiddleware({ id: 'req-12345678' }, {}, () => {
        void (async () => {
          await new Promise((resolve) => setTimeout(resolve, 1));
          expect(actorContext.trace()).toEqual({ requestId: 'req-12345678' });
          actorContext.runAsSystem(() => expect(actorContext.trace()).toEqual({ requestId: 'req-12345678' }));
          done();
        })();
      });
    });
    actorContextMiddleware({}, {}, () => expect(actorContext.trace()).toEqual({}));
  });

  it('gives work run as another actor the trace it is given, else the caller trace', () => {
    actorContext.runRequest(() => {
      actorContext.runAs({ kind: 'system', userId: null }, () => expect(actorContext.trace()).toEqual({ requestId: 'r-1' }));
      actorContext.runAs({ kind: 'system', userId: null }, () => expect(actorContext.trace()).toEqual({ job: 'a.b', jobId: 'j1' }), {
        job: 'a.b',
        jobId: 'j1',
      });
    }, 'r-1');
  });

  it('ignores bindUser without a request holder (fails closed) and opens one per middleware call', () => {
    actorContext.bindUser('u1', 'ADMIN');
    expect(actorContext.current()).toEqual({ kind: 'none' });
    actorContextMiddleware({}, {}, () => expect(actorContext.current()).toEqual({ kind: 'auth' }));
  });
});
