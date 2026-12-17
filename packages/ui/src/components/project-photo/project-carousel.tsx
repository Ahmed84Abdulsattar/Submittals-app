import type { AnchorHTMLAttributes, ComponentType, ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { PhotoLayer } from './photo-layer';
import { PhotoOverlay } from './photo-overlay';
import { useSlideCycle } from './use-slide-cycle';

export interface ProjectSlide {
  id: string;
  code: string;
  name: string;
  href: string;
  photoUrl: string | null;
}

/** Router link (next/link) for the project shown; a plain anchor by default. */
export type SlideLinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface ProjectCarouselProps {
  /** The projects shown one at a time (photo, or the brand rings when a project has none). */
  slides: readonly ProjectSlide[];
  /** Glass pill word (default "All projects"). */
  eyebrow?: string;
  monthLabel?: string;
  /** The page heading, e.g. "Portfolio". */
  title: string;
  /** "3 active projects · Shop Drawings · …" (may hold `<strong>` emphasis). */
  subtitle?: ReactNode;
  linkComponent?: SlideLinkComponent;
  /** "Open project" link text after the project's code and name. */
  openLabel?: string;
  headingLevel?: 1 | 2;
  className?: string;
}

const Anchor: SlideLinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

/** Up to this many projects each has its dot; more are counted ("12 / 100"). */
const MAX_DOTS = 8;

interface StepsProps {
  slides: readonly ProjectSlide[];
  current: number;
  show: (index: number) => void;
}

function Step({ back, onClick }: { back?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="ui-carousel-button ui-press" aria-label={back ? 'Previous project' : 'Next project'} onClick={onClick}>
      <Icon name={back ? 'chevron-left' : 'chevron-right'} size={16} />
    </button>
  );
}

function Steps({ slides, current, show }: StepsProps) {
  return (
    <div role="group" aria-label="Project photos" className="ui-carousel-controls">
      <Step back onClick={() => show(current - 1)} />
      {slides.length <= MAX_DOTS ? (
        slides.map((s, i) => (
          <button key={s.id} type="button" className="ui-carousel-dot" aria-label={`${s.code} ${s.name}`} aria-current={i === current || undefined} onClick={() => show(i)} />
        ))
      ) : (
        <span className="ui-carousel-count">
          {current + 1} / {slides.length}
        </span>
      )}
      <Step onClick={() => show(current + 1)} />
    </div>
  );
}

/**
 * The portfolio banner (product owner, Dec 2026): ONE active project at a time, its whole photo in its own colours at
 * the end of the banner and the text on the brand surface beside it, so nothing covers or darkens the picture. It moves
 * on by itself every 6 s; hover or focus holds it, and the arrows or dots choose a project (it then stays there). The
 * whole banner opens the project shown. The change is not announced: a screen reader user steps with the buttons.
 */
export function ProjectCarousel(props: ProjectCarouselProps) {
  const { slides, linkComponent: Link = Anchor, openLabel = 'Open project', className } = props;
  const { current, show, hold } = useSlideCycle(slides.length);
  const slide = slides[current];
  return (
    <header className={cx('ui-photo-banner ui-carousel ui-on-dark', className)} data-photo={slides.some((s) => s.photoUrl) ? '' : undefined} {...hold}>
      {slide && <PhotoLayer key={slide.id} url={slide.photoUrl} />}
      <PhotoOverlay eyebrow={props.eyebrow ?? 'All projects'} monthLabel={props.monthLabel} title={props.title} subtitle={props.subtitle} headingLevel={props.headingLevel}>
        {slide && (
          <Link href={slide.href} className="ui-carousel-link ui-focus" data-carousel-slide={slide.code}>
            <span className="ui-carousel-code">{slide.code}</span>
            <span className="ui-carousel-name">{slide.name}</span>
            <span className="ui-carousel-open">
              {openLabel}
              <Icon name="chevron-right" size={14} />
            </span>
          </Link>
        )}
        {slides.length > 1 && <Steps {...{ slides, current, show }} />}
      </PhotoOverlay>
    </header>
  );
}
