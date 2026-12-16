import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import type { MosaicLinkComponent, ProjectMosaicTile } from './project-mosaic';
import { PhotoLayer } from './photo-layer';
import { PhotoOverlay } from './photo-overlay';
import { useMosaicCycle } from './use-mosaic-cycle';

export interface ProjectCarouselProps {
  /** The projects shown one at a time (photo, or the brand rings when a project has none). */
  slides: readonly ProjectMosaicTile[];
  /** Glass pill word (default "All projects"). */
  eyebrow?: string;
  monthLabel?: string;
  /** The page heading, e.g. "Portfolio". */
  title: string;
  /** "3 active projects · Shop Drawings · …" (may hold `<strong>` emphasis). */
  subtitle?: ReactNode;
  linkComponent?: MosaicLinkComponent;
  /** "Open project" link text after the project's code and name. */
  openLabel?: string;
  headingLevel?: 1 | 2;
  className?: string;
}

const Anchor: MosaicLinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

interface ControlProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}

function Control({ icon, label, onClick, pressed }: ControlProps) {
  return (
    <button type="button" className="ui-carousel-button ui-press" aria-label={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
}

/**
 * The portfolio banner (owner request, Dec 2026): ONE active project's photo fills the banner at a time and the banner
 * moves on to the next project every 6 s, cross-fading. Under the page heading it names the project shown, as a link
 * to its dashboard. A pause button (WCAG 2.2.2, first in tab order) and previous / next buttons sit at the end; hover or focus holds the
 * current project, as does a hidden tab; reduced motion never advances by itself. The project shown is not announced
 * on every change (no live region): a screen reader user steps with the buttons.
 */
export function ProjectCarousel(props: ProjectCarouselProps) {
  const { slides, linkComponent: Link = Anchor, openLabel = 'Open project', className } = props;
  const cycle = useMosaicCycle(slides.length);
  const index = cycle.current;
  const slide = slides[index];
  return (
    <header
      className={cx('ui-photo-banner ui-carousel ui-on-dark', className)}
      // Without any photo the banner is only as tall as its text. One photo among the projects keeps the full height
      // for all of them: the page under the banner must not move every time the banner steps on.
      data-photo={slides.some((s) => s.photoUrl) ? '' : undefined}
      {...cycle.hold}
    >
      <div aria-hidden="true" className="ui-photo-fallback" />
      {slide && <PhotoLayer key={slide.id} url={slide.photoUrl} focal={slide.focal} />}
      <div aria-hidden="true" className="ui-photo-fade" />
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
      </PhotoOverlay>
      {slides.length > 1 && (
        <div role="group" aria-label="Project photos" className="ui-carousel-controls">
          {cycle.canPlay && <Control icon={cycle.userPaused ? 'play' : 'pause'} label="Pause project photos" pressed={cycle.userPaused} onClick={cycle.togglePaused} />}
          <Control icon="chevron-left" label="Previous project" onClick={() => cycle.go(-1)} />
          <span className="ui-carousel-count">
            {index + 1} / {slides.length}
          </span>
          <Control icon="chevron-right" label="Next project" onClick={() => cycle.go(1)} />
        </div>
      )}
    </header>
  );
}
