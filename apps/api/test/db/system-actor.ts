import { actorContext } from '../../src/platform/actor-context';

/**
 * Tests that call an application service directly (not through HTTP or a job) have no actor, so row-level security
 * (ADR-0019) would show them nothing. This wraps every method call of `service` in `actorContext.runAsSystem`, as the
 * job handlers that normally call these services run.
 */
export function asSystem<T extends object>(service: T): T {
  return new Proxy(service, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]): unknown =>
        actorContext.runAsSystem(() => (value as (...a: unknown[]) => unknown).apply(target, args));
    },
  });
}
