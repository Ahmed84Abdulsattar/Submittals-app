import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStuck } from './use-stuck';

function Bar({ position }: { position: 'sticky' | 'static' }) {
  const { bar, stuck } = useStuck<HTMLDivElement>();
  return (
    <div ref={bar} style={{ position, top: '0px' }} data-stuck={stuck}>
      bar
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('stuck bar', () => {
  it('watches a sticky bar, and leaves a bar that does not stick alone (a page with the scope bar)', () => {
    const observe = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observe;
        disconnect = vi.fn();
      },
    );
    render(<Bar position="static" />);
    expect(observe).not.toHaveBeenCalled();
    cleanup();
    render(<Bar position="sticky" />);
    expect(observe).toHaveBeenCalledTimes(1);
  });
});
