import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectCarousel } from './project-carousel';
import { SLIDE_DWELL_MS } from './use-slide-cycle';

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
  it('shows one project at a time and moves on by itself, until one is chosen', () => {
    vi.useFakeTimers();
    render(<ProjectCarousel slides={slides} title="Portfolio" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(shown()).toBe('/projects/i121');
    act(() => vi.advanceTimersByTime(SLIDE_DWELL_MS));
    expect(shown()).toBe('/projects/i128');
    expect(screen.queryByRole('button', { name: /pause|play/i })).toBeNull();
    // Hovering only holds it.
    const banner = screen.getByRole('banner');
    fireEvent.pointerEnter(banner);
    act(() => vi.advanceTimersByTime(SLIDE_DWELL_MS * 3));
    expect(shown()).toBe('/projects/i128');
    fireEvent.pointerLeave(banner);
    act(() => vi.advanceTimersByTime(SLIDE_DWELL_MS));
    expect(shown()).toBe('/projects/i134');
    fireEvent.click(screen.getByRole('button', { name: 'i128 Police Academy' }));
    act(() => vi.advanceTimersByTime(SLIDE_DWELL_MS * 3));
    expect(shown()).toBe('/projects/i128');
  });

  it('says whether any project has a photo, whichever is shown', () => {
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
    expect(screen.getByRole('button', { name: 'i134 PTB Modifications' }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Next project' }));
    expect(shown()).toBe('/projects/i121');
  });

  it('counts the projects instead of a row of dots when there are many', () => {
    const hundred = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, code: `i${i}`, name: `Project ${i}`, href: `/projects/i${i}`, photoUrl: null }));
    render(<ProjectCarousel slides={hundred} title="Portfolio" />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Next project' }));
    expect(screen.getByText('2 / 100')).toBeTruthy();
  });

  it('has no controls for a single project', () => {
    render(<ProjectCarousel slides={slides.slice(0, 1)} title="Portfolio" />);
    expect(shown()).toBe('/projects/i121');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
