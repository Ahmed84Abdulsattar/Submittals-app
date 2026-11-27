import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectMosaic, mosaicColumns, type ProjectMosaicTile } from './project-mosaic';
import { MOSAIC_DWELL_MS } from './use-mosaic-cycle';

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const tile = (code: string, name: string, photo = true): ProjectMosaicTile => ({
  id: code,
  code,
  name,
  href: `/projects/${code}`,
  photoUrl: photo ? `/img/${code}.jpg` : null,
  focal: { x: 50, y: 35 },
});

const tiles = [
  tile('i128', 'Dubai Police Academy'),
  tile('i125', 'Marina Heights', false),
  tile('i121', 'Palm Court'),
];

const lit = () => document.querySelector('.ui-mosaic-tile[data-lit]')?.getAttribute('href');

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setHidden(false);
});

describe('ProjectMosaic', () => {
  it('heads the portfolio like the hero and makes every tile a link named after its project', () => {
    render(
      <ProjectMosaic
        tiles={tiles}
        title="Portfolio"
        monthLabel="November 2026"
        subtitle="3 active projects · Shop Drawings"
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeInTheDocument();
    expect(screen.getByText('All projects')).toHaveClass('ui-photo-pill');
    const link = screen.getByRole('link', { name: 'i128, Dubai Police Academy' });
    expect(link).toHaveAttribute('href', '/projects/i128');
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('draws a brand-ring tile with the code for a project without a photo', () => {
    render(<ProjectMosaic tiles={tiles} title="Portfolio" />);
    const noPhoto = screen.getByRole('link', { name: /Marina Heights/ });
    expect(noPhoto.querySelector('img')).toBeNull();
    expect(noPhoto.querySelector('.ui-mosaic-rings svg')).not.toBeNull();
    expect(noPhoto).toHaveTextContent('i125');
  });

  it('is static under reduced motion: nothing lit, no cycle, no pause button', () => {
    stubMotion(true);
    render(<ProjectMosaic tiles={tiles} title="Portfolio" />);
    expect(lit()).toBeUndefined();
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 2));
    expect(lit()).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Pause project photos' })).toBeNull();
  });

  it('cross-fades the spotlight from tile to tile every dwell', () => {
    stubMotion(false);
    render(<ProjectMosaic tiles={tiles} title="Portfolio" />);
    expect(lit()).toBe('/projects/i128');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS));
    expect(lit()).toBe('/projects/i125');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 2));
    expect(lit()).toBe('/projects/i128');
  });

  it('lights the hovered or focused tile and pauses while held', () => {
    stubMotion(false);
    render(<ProjectMosaic tiles={tiles} title="Portfolio" />);
    const nav = screen.getByRole('navigation', { name: 'Projects' });
    fireEvent.pointerEnter(nav);
    fireEvent.pointerEnter(screen.getByRole('link', { name: /Palm Court/ }));
    expect(lit()).toBe('/projects/i121');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 3));
    expect(lit()).toBe('/projects/i121');
    fireEvent.pointerLeave(nav);
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS));
    expect(lit()).toBe('/projects/i128');
    act(() => screen.getByRole('link', { name: /Marina Heights/ }).focus());
    expect(lit()).toBe('/projects/i125');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 2));
    expect(lit()).toBe('/projects/i125');
  });

  it('stops while the tab is hidden and with the pause button (WCAG 2.2.2)', () => {
    stubMotion(false);
    render(<ProjectMosaic tiles={tiles} title="Portfolio" />);
    setHidden(true);
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 2));
    expect(lit()).toBe('/projects/i128');
    setHidden(false);
    const pause = screen.getByRole('button', { name: 'Pause project photos' });
    expect(pause).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pause);
    fireEvent.blur(pause);
    expect(pause).toHaveAttribute('aria-pressed', 'true');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 2));
    expect(lit()).toBe('/projects/i128');
  });

  it('folds extra projects into a "+n" tile when there is a list to go to', () => {
    const many = Array.from({ length: 10 }, (_, i) => tile(`p${i}`, `Project ${i}`));
    const { rerender } = render(
      <ProjectMosaic tiles={many} title="Portfolio" moreHref="/projects" />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.getByRole('link', { name: '+3, show all 10 projects' })).toHaveTextContent('+3');
    rerender(<ProjectMosaic tiles={many} title="Portfolio" />);
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.queryByRole('link', { name: /show all/ })).toBeNull();
  });

  it('lays tiles out in one row up to 3, then two rows', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(mosaicColumns)).toEqual([1, 2, 3, 2, 3, 3, 4, 4]);
  });

  it('uses the router link it is given', () => {
    const Link = ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
      <a data-router="" href={href} {...rest}>
        {children}
      </a>
    );
    render(<ProjectMosaic tiles={tiles} title="Portfolio" linkComponent={Link} />);
    expect(screen.getByRole('link', { name: /Palm Court/ })).toHaveAttribute('data-router');
  });
});
