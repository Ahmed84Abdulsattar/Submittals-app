import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHero } from './page-hero';

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('PageHero', () => {
  it('is a 24 px slate tray that re-scopes status colours to the dark palette', () => {
    const { container } = render(<PageHero title="Dashboard">tiles</PageHero>);
    expect(container.querySelector('header')).toHaveClass(
      'rounded-3xl',
      'glass-hero',
      'ui-on-dark',
      'p-2.5',
    );
  });

  it('plays the light sweep once per session, never again', () => {
    stubMotion(false);
    const first = render(<PageHero title="A" />);
    expect(first.container.querySelector('.ui-hero-sweep')).not.toBeNull();
    first.unmount();
    const second = render(<PageHero title="A" />);
    expect(second.container.querySelector('.ui-hero-sweep')).toBeNull();
  });

  it('plays no sweep under reduced motion, or when turned off', () => {
    stubMotion(true);
    const reduced = render(<PageHero title="A" />);
    expect(reduced.container.querySelector('.ui-hero-sweep')).toBeNull();
    reduced.unmount();
    stubMotion(false);
    const off = render(<PageHero title="A" sweep={false} />);
    expect(off.container.querySelector('.ui-hero-sweep')).toBeNull();
  });
});
