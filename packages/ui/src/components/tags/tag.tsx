import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import type { StatusTone } from '../../tokens';
import { toneStyles } from '../badge/status';

export interface TagProps {
  tone: StatusTone;
  /**
   * Omit only for a plain neutral tag of free text (e.g. Issues status "Open", "In progress"): the words are the
   * signal there, there is no colour meaning to back up. Coloured tones keep an icon.
   */
  icon?: IconName;
  /** Visible text. */
  children: string;
  /** Longer text for assistive tech and the tooltip, when the visible text is short. */
  description?: string;
  className?: string;
}

/**
 * Small state marker (4 px radius): icon + text on a tinted surface (colour is never the only signal). For state only
 * (status, "corrected in app", role); counts are plain text.
 * The base of the revision, source, corrected, month-state and calculated markers.
 */
export function Tag({ tone, icon, children, description, className }: TagProps) {
  return (
    <span
      title={description}
      aria-label={description ? `${children}: ${description}` : undefined}
      className={cx(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-sm border py-0.5 text-xs font-medium',
        icon ? 'px-2' : 'px-2.5',
        toneStyles[tone].surface,
        className,
      )}
    >
      {icon && <Icon name={icon} size={16} />}
      <span className="truncate">{children}</span>
    </span>
  );
}
