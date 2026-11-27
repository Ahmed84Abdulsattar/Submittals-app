import type { AnchorHTMLAttributes, ComponentType, CSSProperties, ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { RingsMark } from '../canvas/rings-mark';
import { cx } from '../../lib/cx';
import type { FocalPoint } from './focal';
import { PhotoLayer } from './photo-layer';
import { PhotoOverlay } from './photo-overlay';
import { useMosaicCycle } from './use-mosaic-cycle';

export interface ProjectMosaicTile {
  id: string;
  code: string;
  name: string;
  href: string;
  photoUrl: string | null;
  focal?: FocalPoint;
}

/** Router link (next/link) for the tiles; a plain anchor by default. */
export type MosaicLinkComponent = ComponentType<
  AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }
>;

export interface ProjectMosaicProps {
  tiles: readonly ProjectMosaicTile[];
  /** Glass pill word (default "All projects"). */
  eyebrow?: string;
  monthLabel?: string;
  /** The page heading, e.g. "Portfolio". */
  title: string;
  accentLine?: string;
  /** "3 active projects · Shop Drawings · 62 latest submittals · Times in UTC" (may hold `<strong>` emphasis). */
  subtitle?: ReactNode;
  actions?: ReactNode;
  linkComponent?: MosaicLinkComponent;
  /** Tiles drawn at most; with `moreHref` the last one becomes a "+n" tile (default 8). */
  maxTiles?: number;
  /** Where the "+n" tile goes (the Projects list); without it the extra tiles are simply not drawn. */
  moreHref?: string;
  headingLevel?: 1 | 2;
  className?: string;
}

const Anchor: MosaicLinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

/** Columns of the tile grid: one row up to 3 tiles, then two rows. */
export const mosaicColumns = (n: number): number => (n <= 3 ? Math.max(n, 1) : Math.ceil(n / 2));

function MosaicTileContent({ tile }: { tile: ProjectMosaicTile }) {
  return (
    <>
      {!tile.photoUrl && (
        <span aria-hidden="true" className="ui-mosaic-rings">
          <RingsMark size={120} rings={7} />
        </span>
      )}
      <PhotoLayer url={tile.photoUrl} focal={tile.focal} rings={false} />
      <span aria-hidden="true" className="ui-mosaic-code">
        {tile.code}
      </span>
    </>
  );
}

function PauseToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="ui-mosaic-toggle ui-press"
      aria-label="Pause project photos"
      aria-pressed={paused}
      onClick={onToggle}
    >
      <Icon name={paused ? 'play' : 'pause'} size={16} />
    </button>
  );
}

interface MosaicTilesProps {
  tiles: readonly ProjectMosaicTile[];
  total: number;
  overflow: number;
  moreHref?: string;
  Link: MosaicLinkComponent;
}

/** The tile grid: one link per project, the optional "+n" link, and the pause button while the cycle can play. */
function MosaicTiles({ tiles, total, overflow, moreHref, Link }: MosaicTilesProps) {
  const cycle = useMosaicCycle(tiles.length);
  const style = {
    '--mosaic-cols': mosaicColumns(tiles.length + (overflow > 0 ? 1 : 0)),
  } as CSSProperties;
  return (
    <nav aria-label="Projects" className="ui-mosaic-tiles" style={style} {...cycle.hold}>
      {tiles.map((tile, i) => (
        <Link
          key={tile.id}
          href={tile.href}
          aria-label={`${tile.code}, ${tile.name}`}
          className="ui-mosaic-tile"
          data-lit={cycle.lit === i ? '' : undefined}
          onPointerEnter={() => cycle.point(i)}
          onFocus={() => cycle.point(i)}
        >
          <MosaicTileContent tile={tile} />
        </Link>
      ))}
      {overflow > 0 && moreHref && (
        <Link href={moreHref} aria-label={`+${overflow}, show all ${total} projects`} className="ui-mosaic-tile">
          <span aria-hidden="true" className="ui-mosaic-more">
            +{overflow}
          </span>
        </Link>
      )}
      {cycle.canPlay && <PauseToggle paused={cycle.userPaused} onToggle={cycle.togglePaused} />}
    </nav>
  );
}

/**
 * D43 portfolio banner: the active projects as a mosaic of photo tiles (or brand-ring tiles with the code) beside the
 * banner content. A spotlight cross-fades from tile to tile every 6 s while the lit photo drifts; it pauses on hover,
 * on focus, while the tab is hidden and with the pause button; reduced motion is static. Each tile is a link named
 * "<code>, <project name>" and the "+n" link "+n, show all <total> projects": the name starts with the visible text
 * (WCAG 2.5.3; axe drops a parenthesised "(code)" when it compares).
 */
export function ProjectMosaic(props: ProjectMosaicProps) {
  const { tiles, maxTiles = 8, moreHref, className } = props;
  const overflow = moreHref && tiles.length > maxTiles ? tiles.length - (maxTiles - 1) : 0;
  const shown = tiles.slice(0, overflow > 0 ? maxTiles - 1 : maxTiles);
  return (
    <header className={cx('ui-photo-banner ui-mosaic ui-on-dark', className)}>
      <div aria-hidden="true" className="ui-photo-fallback" />
      <PhotoOverlay
        eyebrow={props.eyebrow ?? 'All projects'}
        monthLabel={props.monthLabel}
        title={props.title}
        accentLine={props.accentLine}
        subtitle={props.subtitle}
        headingLevel={props.headingLevel}
      />
      {shown.length > 0 && (
        <MosaicTiles
          tiles={shown}
          total={tiles.length}
          overflow={overflow}
          moreHref={moreHref}
          Link={props.linkComponent ?? Anchor}
        />
      )}
      {props.actions && <div className="ui-photo-actions">{props.actions}</div>}
    </header>
  );
}
