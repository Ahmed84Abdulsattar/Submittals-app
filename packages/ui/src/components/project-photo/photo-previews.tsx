import { cx } from '../../lib/cx';
import type { FocalPoint } from './focal';
import { ProjectThumb, type ProjectThumbSize } from './project-thumb';

/** One place the thumbnail appears in the app, at the size it has there. */
export interface ThumbPlace {
  size: ProjectThumbSize;
  /** Where it appears, e.g. "Project dashboard". */
  label: string;
}

/** The two places a project photo shows as a thumbnail. */
export const THUMB_PLACES: readonly ThumbPlace[] = [
  { size: 'lg', label: 'Project dashboard' },
  { size: 'sm', label: 'Lists and project picker' },
];

export interface ThumbPreviewProps {
  url: string;
  focal?: FocalPoint;
  /** Project Code, on the tile while the photo loads or if it fails. */
  code: string;
  /** Default THUMB_PLACES. */
  places?: readonly ThumbPlace[];
  /** One row that wraps (default) or one thumbnail per line (a narrow column). */
  layout?: 'row' | 'column';
  className?: string;
}

/**
 * The photo as the app shows it small: one thumbnail per place, cropped at the focal point, with the place named next
 * to it. The one preview used by Project settings and by the photo editor (where it follows the focal point live).
 */
export function ThumbPreview({ url, focal, code, places = THUMB_PLACES, layout = 'row', className }: ThumbPreviewProps) {
  const flow = layout === 'row' ? 'flex-wrap items-center gap-x-6' : 'flex-col items-start';
  return (
    <ul className={cx('m-0 flex list-none gap-y-2 p-0', flow, className)}>
      {places.map((place) => (
        <li key={`${place.size}-${place.label}`} className="flex items-center gap-2 text-xs text-fg-muted">
          <ProjectThumb photoUrl={url} focal={focal} code={code} size={place.size} />
          {place.label}
        </li>
      ))}
    </ul>
  );
}
