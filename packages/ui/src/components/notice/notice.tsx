import { useId, type ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface NoticeProps {
  /** Colour of the start bar and the default icon. Default info. */
  tone?: NoticeTone;
  /** Optional bold first line; it is also the note's accessible name, so a screen reader announces the alert by it. */
  title?: string;
  /** The sentence(s) of the note. */
  children: ReactNode;
  /** One optional action at the end (a tertiary Button or a link). */
  action?: ReactNode;
  /** Replaces the tone's icon. */
  icon?: IconName;
  /**
   * note (default) for a standing remark; status when it appears after something the user did; alert only for an
   * error that needs attention at once.
   */
  role?: 'note' | 'status' | 'alert';
  className?: string;
}

const tones: Record<NoticeTone, { bar: string; icon: IconName }> = {
  info: { bar: 'border-s-review', icon: 'info' },
  success: { bar: 'border-s-approved', icon: 'check-circle' },
  warning: { bar: 'border-s-nosub', icon: 'alert' },
  danger: { bar: 'border-s-rejected', icon: 'alert' },
  neutral: { bar: 'border-s-neutral', icon: 'info' },
};

/**
 * The one inline note of the app ("Every row has no location", "The running month cannot be closed"): a card
 * surface with a 1 px line, a 3 px bar at the inline start in the tone's colour, an icon, the text and at most one
 * action. The text stays slate (theme text) whatever the tone, so it always reads at AA; the colour and the icon
 * only support it. Not for page-level errors (ErrorState) or for empty pages (EmptyState).
 */
export function Notice({ tone = 'info', title, children, action, icon, role = 'note', className }: NoticeProps) {
  const t = tones[tone];
  const titleId = useId();
  return (
    <div
      role={role}
      aria-labelledby={title ? titleId : undefined}
      data-tone={tone}
      className={cx(
        'flex flex-wrap items-start gap-x-3 gap-y-2 rounded-md border border-(--glass-card-edge) border-s-[3px] bg-card px-4 py-3 text-sm text-fg',
        t.bar,
        className,
      )}
    >
      <Icon name={icon ?? t.icon} size={20} className="shrink-0" />
      <div className="min-w-0 flex-1 basis-48 text-pretty">
        {title && (
          <p id={titleId} className="m-0 font-semibold">
            {title}
          </p>
        )}
        <div className={cx(title && 'text-fg-muted')}>{children}</div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
