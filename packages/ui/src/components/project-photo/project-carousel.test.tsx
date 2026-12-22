import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectCarousel, type ProjectSlide } from './project-carousel';
import { ProjectHero, ProjectHeroSkeleton } from './project-hero';

const slides: ProjectSlide[] = [
  { id: '1', code: 'i120', name: 'Harbour Gate', href: '/projects/i120', photoUrl: '/a.jpg', focal: { x: 20, y: 70 } },
  { id: '2', code: 'i128', name: 'Tower Residences', href: '/projects/i128', photoUrl: null },
  { id: '3', code: 'i134', name: 'Marina Mall', href: '/projects/i134', photoUrl: '/c.jpg' },
];

/** The browser's motion setting: `reduce` true = prefers-reduced-motion. */
function setMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const carousel = () => screen.getByRole('region', { name: 'Project photos' });
const shown = () => document.querySelector('[data-carousel-slide]')?.getAttribute('data-carousel-slide');
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const button = (name: string) => screen.getByRole('button', { name });
const show = (list = slides) => render(<ProjectCarousel slides={list} label="Project photos" />);

beforeEach(() => {
  vi.useFakeTimers();
  setMotion(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ProjectCarousel auto-play', () => {
  it('moves to the next project every 8 s and wraps to the first', () => {
    show();
    expect(shown()).toBe('i120');
    wait(7900);
    expect(shown()).toBe('i120');
    wait(100);
    expect(shown()).toBe('i128');
    wait(8000);
    expect(shown()).toBe('i134');
    wait(8000);
    expect(shown()).toBe('i120');
  });

  it('waits while the mouse is over it and goes on after it leaves', () => {
    show();
    fireEvent.pointerEnter(carousel(), { pointerType: 'mouse' });
    wait(20000);
    expect(shown()).toBe('i120');
    fireEvent.pointerLeave(carousel());
    wait(8000);
    expect(shown()).toBe('i128');
  });

  it('waits while keyboard focus is inside it', () => {
    show();
    act(() => button('Next project').focus());
    wait(20000);
    expect(shown()).toBe('i120');
    act(() => button('Next project').blur());
    wait(8000);
    expect(shown()).toBe('i128');
  });

  it('waits while a finger is on it', () => {
    show();
    fireEvent.pointerDown(carousel(), { pointerType: 'touch', clientX: 100, clientY: 50 });
    wait(20000);
    expect(shown()).toBe('i120');
    fireEvent.pointerUp(carousel(), { pointerType: 'touch', clientX: 100, clientY: 50 });
    wait(8000);
    expect(shown()).toBe('i128');
  });

  it('has a pause button that stops it for good, and play starts it again at once', () => {
    show();
    fireEvent.click(button('Pause slides'));
    wait(30000);
    expect(shown()).toBe('i120');
    expect(screen.queryByRole('button', { name: 'Pause slides' })).toBeNull();
    // Play is pressed with focus inside the carousel: it still starts.
    act(() => button('Play slides').focus());
    fireEvent.click(button('Play slides'));
    wait(8000);
    expect(shown()).toBe('i128');
    expect(button('Pause slides')).toBeInTheDocument();
  });

  it('gives a slide chosen by hand its full 8 s', () => {
    show();
    wait(6000);
    fireEvent.click(button('Next project'));
    expect(shown()).toBe('i128');
    wait(7900);
    expect(shown()).toBe('i128');
    wait(100);
    expect(shown()).toBe('i134');
  });

  it('does not play with reduced motion: no pause button, no fade, the arrows still work', () => {
    setMotion(true);
    show();
    wait(60000);
    expect(shown()).toBe('i120');
    expect(screen.queryByRole('button', { name: /slides/ })).toBeNull();
    fireEvent.click(button('Next project'));
    expect(shown()).toBe('i128');
  });

  it('does not play with one project, and shows no controls', () => {
    show(slides.slice(0, 1));
    wait(60000);
    expect(shown()).toBe('i120');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ProjectCarousel controls', () => {
  it('steps with the arrows, wrapping at both ends', () => {
    show();
    fireEvent.click(button('Previous project'));
    expect(shown()).toBe('i134');
    fireEvent.click(button('Next project'));
    expect(shown()).toBe('i120');
  });

  it('has one named dot per project; the current one is marked', () => {
    show();
    const dot = button('i134 Marina Mall');
    expect(button('i120 Harbour Gate')).toHaveAttribute('aria-current', 'true');
    fireEvent.click(dot);
    expect(shown()).toBe('i134');
    expect(dot).toHaveAttribute('aria-current', 'true');
    expect(button('i120 Harbour Gate')).not.toHaveAttribute('aria-current');
  });

  it('still has dots at 5 projects, the most that fit a 360 px phone beside the buttons', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ ...slides[0], id: `p${i}`, code: `i${200 + i}` }) as ProjectSlide);
    show(five);
    expect(screen.getAllByRole('button', { name: /^i2/ })).toHaveLength(5);
  });

  it('puts the pause button first in the banner, before the slide link', () => {
    show();
    const first = carousel().querySelector('a, button');
    expect(first).toBe(button('Pause slides'));
  });

  it('counts instead of dots above 5 projects', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...slides[0], id: `p${i}`, code: `i${200 + i}` }) as ProjectSlide);
    show(many);
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^i2/ })).toBeNull();
  });

  const swipe = (fromX: number, toX: number, toY = 50) => {
    fireEvent.pointerDown(carousel(), { pointerType: 'touch', clientX: fromX, clientY: 50 });
    fireEvent.pointerUp(carousel(), { pointerType: 'touch', clientX: toX, clientY: toY });
  };

  it('swipes on touch: to the start shows the next project, to the end the previous; a scroll or a tap does nothing', () => {
    show();
    swipe(200, 120);
    expect(shown()).toBe('i128');
    swipe(120, 200);
    expect(shown()).toBe('i120');
    swipe(200, 150, 300);
    swipe(200, 190);
    expect(shown()).toBe('i120');
  });

  it('does not open the project with the click that ends a swipe', () => {
    const onOpen = vi.fn();
    render(<ProjectCarousel slides={slides} label="Project photos" onOpen={onOpen} />);
    swipe(200, 120);
    const click = createEvent.click(screen.getByRole('link'));
    fireEvent(screen.getByRole('link'), click);
    expect(click.defaultPrevented).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('ProjectCarousel slide', () => {
  it('is a named carousel whose slide says "n of m" and is announced politely only when it is not playing', () => {
    show();
    expect(carousel()).toHaveAttribute('aria-roledescription', 'carousel');
    const slide = screen.getByRole('group', { name: '1 of 3' });
    expect(slide).toHaveAttribute('aria-roledescription', 'slide');
    expect(slide.parentElement).toHaveAttribute('aria-live', 'off');
    fireEvent.click(button('Pause slides'));
    fireEvent.click(button('Next project'));
    expect(screen.getByRole('group', { name: '2 of 3' }).parentElement).toHaveAttribute('aria-live', 'polite');
  });

  it('shows the code and name as a link that opens the project, with no heading', () => {
    const onOpen = vi.fn();
    render(<ProjectCarousel slides={slides} label="Project photos" onOpen={onOpen} />);
    const link = screen.getByRole('link', { name: 'i120 Harbour Gate Open project' });
    expect(link).toHaveAttribute('href', '/projects/i120');
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith(slides[0], expect.anything());
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('crops the photo at the focal point and draws the brand rings when a project has no photo', () => {
    show();
    const slide = () => document.querySelector('[data-carousel-slide]') as HTMLElement;
    expect(slide().querySelector('img')).toHaveStyle({ objectPosition: '20% 70%' });
    expect(slide().querySelector('img')).toHaveAttribute('alt', '');
    fireEvent.click(button('Next project'));
    expect(slide().querySelector('img')).toBeNull();
    expect(slide().querySelector('.ui-photo-hero-fallback svg')).not.toBeNull();
  });

  it('keeps the slide before underneath for the cross-fade, hidden and without a second link', () => {
    show();
    expect(document.querySelector('[data-enter]')).toBeNull();
    fireEvent.click(button('Next project'));
    expect(document.querySelector('[data-carousel-slide]')).toHaveAttribute('data-enter');
    const under = document.querySelector('.ui-photo-hero-slide[aria-hidden="true"]') as HTMLElement;
    expect(within(under).getByText('Harbour Gate')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('renders nothing without projects', () => {
    const { container } = show([]);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ProjectHero', () => {
  it('shows one project: photo at the focal point, code and name, no heading, link or controls', () => {
    const { container } = render(<ProjectHero code="i128" name="Tower Residences" photoUrl="/t.jpg" focal={{ x: 10, y: 90 }} />);
    const hero = container.querySelector('[data-hero="i128"]') as HTMLElement;
    expect(hero).toHaveTextContent('i128');
    expect(hero).toHaveTextContent('Tower Residences');
    expect(hero.querySelector('img')).toHaveStyle({ objectPosition: '10% 90%' });
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('can be the picture alone: no code or name on it, and nothing for a screen reader', () => {
    const { container } = render(<ProjectHero code="i128" name="Tower Residences" photoUrl="/t.jpg" caption={false} />);
    const hero = container.querySelector('[data-hero="i128"]') as HTMLElement;
    expect(hero).toHaveTextContent('');
    expect(hero.querySelector('.ui-photo-hero-caption')).toBeNull();
    expect(hero.querySelector('img')).not.toBeNull();
    expect(hero).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the brand surface when there is no photo or the photo fails', () => {
    const { container } = render(<ProjectHero code="i128" name="Tower Residences" photoUrl="/broken.jpg" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.ui-photo-hero-fallback svg')).not.toBeNull();
  });

  it('has a placeholder of the same frame while projects load', () => {
    const { container } = render(<ProjectHeroSkeleton />);
    const frame = container.querySelector('[data-hero-loading]');
    expect(frame).toHaveClass('ui-photo-hero');
    expect(frame).toHaveAttribute('aria-busy', 'true');
    expect(frame).toHaveTextContent('');
  });
});
