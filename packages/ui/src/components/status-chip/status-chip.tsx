import type { CSSProperties } from 'react';
import { cx } from '../../lib/cx';
import { statusColorDark, statusColorOf, statusKeyOf } from '../../status-map';
import { Tooltip } from '../tooltip/tooltip';

export interface StatusChipProps {
  /** What the chip shows: the status letter ("A", "UR") or a bucket label ("A·B"). Letters only, never the description. */
  code: string;
  /**
   * Meaning of the code from the project's status list (data). Becomes the tooltip, the `title` and the
   * accessible name ("B, Approved as noted"), so colour and letters are never the only signal.
   */
  description?: string;
  size?: 'sm' | 'md';
  /**
   * Make the chip a focusable control that opens a tooltip on hover and keyboard focus (legends, tiles).
   * Without it the description is available through `title` and the accessible name only.
   */
  tooltip?: boolean;
  /** The chip sits on the slate hero or rail: use the dark palette whatever the page theme. */
  onDark?: boolean;
  className?: string;
}

const warned = new Set<string>();

function styleOf(code: string, onDark?: boolean): { style: CSSProperties; known: boolean } {
  const colour = onDark ? statusColorDark(code) : statusColorOf(code);
  if (!colour) {
    if (!warned.has(code)) {
      warned.add(code);
      console.warn(
        `StatusChip: "${code}" is not in the status palette, showing the grey "?" chip.`,
      );
    }
    return {
      known: false,
      style: {
        borderColor: 'var(--status-tr-edge)',
        color: onDark ? 'var(--hero-fg)' : 'var(--fg)',
        background: 'transparent',
      },
    };
  }
  // Terminated is always an outline chip: its grey mark does not reach 4.5:1 with a letter on it in both themes.
  if (statusKeyOf(code) === 'TR') {
    return {
      known: true,
      style: {
        borderColor: colour.edge,
        color: onDark ? 'var(--hero-fg)' : 'var(--fg)',
        background: 'transparent',
      },
    };
  }
  return {
    known: true,
    style: { background: colour.mark, color: colour.ink, borderColor: colour.edge },
  };
}

/** Whole-pixel boxes: 24 px (tiles, legends) and 28 px (table rows), 12 px letters, a true circle for one letter (min width = height), a pill for two. */
const sizes = { sm: 'h-6 min-w-6 px-1.5', md: 'h-7 min-w-7 px-2' } as const;

/** Round letter chip in the status colour, with an edge ring for light fills (WCAG 1.4.11). */
export function StatusChip({
  code,
  description,
  size = 'sm',
  tooltip,
  onDark,
  className,
}: StatusChipProps) {
  const { style, known } = styleOf(code, onDark);
  const shown = known ? code : '?';
  const name = description ? `${code}, ${description}` : known ? code : `Unknown status ${code}`;
  const classes = cx(
    'inline-flex shrink-0 items-center justify-center rounded-full border text-chip font-semibold',
    sizes[size],
    className,
  );
  if (tooltip && description) {
    return (
      <Tooltip content={description} delay={100}>
        <button type="button" aria-label={name} className={cx(classes, 'ui-focus ui-press ui-pop cursor-pointer hover:shadow-raised')} style={style}>
          {shown}
        </button>
      </Tooltip>
    );
  }
  return (
    <span
      role="img"
      title={description ?? name}
      aria-label={name}
      className={classes}
      style={style}
    >
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}
