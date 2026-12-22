import { useEffect, type AnchorHTMLAttributes, type ComponentType, type MouseEvent } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import type { FocalPoint } from './focal';
import { HeroCaption, HeroPhoto } from './project-hero';
import { useSlideCycle, useSlideSwipe } from './use-slide-cycle';

export interface ProjectSlide {
  id: string;
  /** Project Code (cell C4), e.g. "i128". */
  code: string;
  name: string;
  /** Where the slide leads: the project's dashboard. */
  href: string;
  /** The project's photo, or null: brand slate with the rings. */
  photoUrl: string | null;
  /** Where the crop stays, in percent of the photo (default its centre). */
  focal?: FocalPoint;
}

/** Router link (next/link) for the project shown; a plain anchor by default. */
export type SlideLinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface ProjectCarouselProps {
  /** The projects shown one at a time. */
  slides: readonly ProjectSlide[];
  /** Accessible name of the carousel, e.g. "Project photos". */
  label: string;
  linkComponent?: SlideLinkComponent;
  /** Called on a click on the slide's link (it stays a real link with its `href`). */
  onOpen?: (slide: ProjectSlide, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Link text after the project's code and name (default "Open project"). */
  openLabel?: string;
  /** How long a slide stays before the next one, in ms (default 8000). */
  dwellMs?: number;
  className?: string;
}

const Anchor: SlideLinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

/**
 * Up to this many projects each has its dot; more are counted ("12 / 100"). Five dots with the three 44 px buttons
 * still fit a 360 px phone.
 */
const MAX_DOTS = 5;

interface ControlsProps {
  slides: readonly ProjectSlide[];
  current: number;
  show: (index: number) => void;
  /** Present when the banner can play by itself: the pause / play button. */
  play?: { paused: boolean; toggle: () => void } | undefined;
}

function RoundButton({ label, icon, onClick }: { label: string; icon: 'pause' | 'play' | 'chevron-left' | 'chevron-right'; onClick: () => void }) {
  return (
    <button type="button" className="ui-carousel-button ui-press" aria-label={label} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
}

function Dots({ slides, current, show }: ControlsProps) {
  if (slides.length > MAX_DOTS) {
    return (
      <span className="ui-carousel-count">
        {current + 1} / {slides.length}
      </span>
    );
  }
  return slides.map((s, i) => (
    <button
      key={s.id}
      type="button"
      className="ui-carousel-dot"
      aria-label={`${s.code} ${s.name}`}
      aria-current={i === current ? 'true' : undefined}
      onClick={() => show(i)}
    />
  ));
}

/**
 * Pause / play, previous, the dots and next. The group comes before the slides in the page, so the pause button is the
 * first thing a keyboard reaches in the banner (WCAG 2.2.2); on screen it sits at the top end.
 */
function Controls(props: ControlsProps) {
  const { current, show, play } = props;
  return (
    <div role="group" aria-label="Slide controls" className="ui-carousel-controls">
      {play && (
        <RoundButton label={play.paused ? 'Play slides' : 'Pause slides'} icon={play.paused ? 'play' : 'pause'} onClick={play.toggle} />
      )}
      <RoundButton label="Previous project" icon="chevron-left" onClick={() => show(current - 1)} />
      <Dots {...props} />
      <RoundButton label="Next project" icon="chevron-right" onClick={() => show(current + 1)} />
    </div>
  );
}

interface SlideProps {
  slide: ProjectSlide;
  onOpen: ProjectCarouselProps['onOpen'] | undefined;
  openLabel: string | undefined;
  /** "3 of 7". */
  position: string;
  /** Fade in over the slide before (not on the first render). */
  enter: boolean;
  Link: SlideLinkComponent;
  /** True once, for the click that ends a swipe. */
  endsSwipe: () => boolean;
}

/** The slide shown before, kept under the new one while it fades in: a picture only, no link, hidden from assistive tech. */
function SlideUnder({ slide }: { slide: ProjectSlide }) {
  return (
    <div className="ui-photo-hero-slide" aria-hidden="true">
      <HeroPhoto photoUrl={slide.photoUrl} focal={slide.focal} />
      <p className="ui-photo-hero-caption">
        <HeroCaption code={slide.code} name={slide.name} />
      </p>
    </div>
  );
}

function Slide({ slide, position, enter, Link, onOpen, openLabel = 'Open project', endsSwipe }: SlideProps) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    // The click that ends a swipe changed the slide; it does not open the project.
    if (endsSwipe()) {
      event.preventDefault();
      return;
    }
    onOpen?.(slide, event);
  };
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={position}
      className="ui-photo-hero-slide"
      data-active=""
      data-enter={enter ? '' : undefined}
      data-carousel-slide={slide.code}
    >
      <HeroPhoto photoUrl={slide.photoUrl} focal={slide.focal} />
      <Link href={slide.href} className="ui-photo-hero-caption ui-photo-hero-link ui-focus" onClick={open}>
        <HeroCaption code={slide.code} name={slide.name}>
          <span className="ui-photo-hero-open">
            {openLabel}
            <Icon name="chevron-right" size={16} />
          </span>
        </HeroCaption>
      </Link>
    </div>
  );
}

/** Fetches the next slide's photo ahead of its turn, so the cross-fade shows the picture, not the brand surface first. */
function usePreload(url: string | null | undefined) {
  useEffect(() => {
    if (url && typeof Image === 'function') new Image().src = url;
  }, [url]);
}

/**
 * The photo banner of All projects (product owner, 22 Dec 2026): one project at a time across the page, its photo
 * cropped at the focal point, the code and name on a slate plate; the whole slide opens the project. It cross-fades to
 * the next project every 8 s, waits while hovered, focused or touched, and has a pause button, arrows, dots and touch
 * swipe. With reduced motion it does not play and slides swap without a fade. While it plays, changes are not
 * announced; when it is still (paused, or in use), the new slide's code and name are read politely. The slide itself is
 * a group named "n of m".
 */
export function ProjectCarousel(props: ProjectCarouselProps) {
  const { slides, label, linkComponent: Link = Anchor, className } = props;
  const cycle = useSlideCycle(slides.length, props.dwellMs);
  const { current, previous, show, hold } = cycle;
  const swipe = useSlideSwipe((by) => show(current + by), (touch) => hold.set({ touch }));
  usePreload(cycle.running ? slides[(current + 1) % Math.max(slides.length, 1)]?.photoUrl : null);
  const slide = slides[current];
  if (!slide) return null;
  const under = previous === null ? undefined : slides[previous];
  const shared = { Link, onOpen: props.onOpen, openLabel: props.openLabel, endsSwipe: swipe.endsSwipe };
  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      className={cx('ui-photo-hero ui-carousel ui-on-dark', className)}
      data-carousel=""
      {...hold.handlers}
      {...swipe.handlers}
    >
      {slides.length > 1 && (
        <Controls slides={slides} current={current} show={show} play={cycle.canPlay ? { paused: cycle.paused, toggle: cycle.toggle } : undefined} />
      )}
      <div aria-live={cycle.running ? 'off' : 'polite'} aria-atomic="false">
        {under && <SlideUnder key={under.id} slide={under} />}
        <Slide key={slide.id} slide={slide} position={`${current + 1} of ${slides.length}`} enter={previous !== null} {...shared} />
      </div>
    </section>
  );
}
