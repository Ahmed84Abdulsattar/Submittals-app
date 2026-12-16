import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectCarousel } from './project-carousel';
import { MOSAIC_DWELL_MS } from './use-mosaic-cycle';

vi.mock('../../lib/motion', () => ({ canAnimate: () => true }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const slides = [
  { id: 'a', code: 'i121', name: 'Elysian Mansion', href: '/projects/i121', photoUrl: '/a.jpg' },
  { id: 'b', code: 'i128', name: 'Police Academy', href: '/projects/i128', photoUrl: null },
  { id: 'c', code: 'i134', name: 'PTB Modifications', href: '/projects/i134', photoUrl: '/c.jpg' },
];

const shown = () => screen.getByRole('link', { name: /Open project/ }).getAttribute('href');

describe('ProjectCarousel', () => {
  it('shows one project at a time and moves on by itself until paused', () => {
    vi.useFakeTimers();
    render(<ProjectCarousel slides={slides} title="Portfolio" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(shown()).toBe('/projects/i121');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS));
    expect(shown()).toBe('/projects/i128');
    fireEvent.click(screen.getByRole('button', { name: 'Pause project photos' }));
    expect(screen.getByRole('button', { name: 'Pause project photos' }).getAttribute('aria-pressed')).toBe('true');
    act(() => vi.advanceTimersByTime(MOSAIC_DWELL_MS * 3));
    expect(shown()).toBe('/projects/i128');
  });

  it('keeps one height while it steps on: full when any project has a photo, as low as its text when none has', () => {
    const { container, unmount } = render(<ProjectCarousel slides={slides} title="Portfolio" />);
    const banner = container.firstElementChild as HTMLElement;
    expect(banner.hasAttribute('data-photo')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next project' }));
    expect(shown()).toBe('/projects/i128');
    expect(banner.hasAttribute('data-photo')).toBe(true);
    unmount();
    const bare = render(<ProjectCarousel slides={slides.map((s) => ({ ...s, photoUrl: null }))} title="Portfolio" />);
    expect((bare.container.firstElementChild as HTMLElement).hasAttribute('data-photo')).toBe(false);
  });

  it('steps back and on with the buttons, wrapping round', () => {
    render(<ProjectCarousel slides={slides} title="Portfolio" />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous project' }));
    expect(shown()).toBe('/projects/i134');
    expect(screen.getByText('3 / 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next project' }));
    expect(shown()).toBe('/projects/i121');
  });

  it('has no controls for a single project', () => {
    render(<ProjectCarousel slides={slides.slice(0, 1)} title="Portfolio" />);
    expect(shown()).toBe('/projects/i121');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
