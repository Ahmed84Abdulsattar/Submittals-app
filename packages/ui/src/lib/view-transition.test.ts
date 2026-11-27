import { afterEach, describe, expect, it, vi } from 'vitest';
import { canViewTransition, runViewTransition } from './view-transition';

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

type Start = (update: () => Promise<void>) => { updateCallbackDone: Promise<void>; finished: Promise<void> };

function stubApi(seen: string[]) {
  const start: Start = (update) => {
    const done = update();
    return { updateCallbackDone: done, finished: done.then(() => seen.push('finished')).then(() => undefined) };
  };
  Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
});

describe('runViewTransition (section 14.4.3)', () => {
  it('calls the update directly without the API', async () => {
    stubMotion(false);
    const update = vi.fn();
    expect(canViewTransition()).toBe(false);
    await runViewTransition(update);
    expect(update).toHaveBeenCalledOnce();
  });

  it('calls the update directly with reduced motion even when the API exists', async () => {
    stubMotion(true);
    stubApi([]);
    expect(canViewTransition()).toBe(false);
    const update = vi.fn();
    await runViewTransition(update);
    expect(update).toHaveBeenCalledOnce();
  });

  it('names the source before, the target after the update, and clears both at the end', async () => {
    stubMotion(false);
    const seen: string[] = [];
    stubApi(seen);
    const source = document.createElement('span');
    const target = document.createElement('h2');
    let duringUpdate = '';
    await runViewTransition(
      () => {
        duringUpdate = source.style.getPropertyValue('view-transition-name');
      },
      { from: { ref: source }, to: () => ({ ref: target }) },
    );
    expect(duringUpdate).toBe('');
    expect(seen).toEqual(['finished']);
    expect(source.style.getPropertyValue('view-transition-name')).toBe('');
    expect(target.style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('skips a source that is no longer in the DOM (null)', async () => {
    stubMotion(false);
    stubApi([]);
    await expect(runViewTransition(() => undefined, { from: { ref: null } })).resolves.toBeUndefined();
  });
});
