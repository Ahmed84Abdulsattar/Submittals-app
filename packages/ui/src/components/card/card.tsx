import { createElement, useId, type ElementType, type ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { OnSurfaceContext } from '../../lib/surface';

export interface CardProps {
  /** Heading text. Renders an h2 by default; the card is then labelled by it. */
  title?: string;
  /** Heading level for the title (default 2). */
  headingLevel?: 2 | 3 | 4;
  description?: string;
  /** Right-hand slot in the header (buttons, filters). */
  actions?: ReactNode;
  /** Remove body padding (tables that go edge to edge). */
  flush?: boolean;
  /** @deprecated Does nothing: a plain card does not react to hover. Remove it from callers. */
  lift?: boolean;
  /**
   * Clickable card: the deeper shadow fades in on hover (nothing moves) and an arrow-up-right sits in its top-end
   * corner. Pass `href` (renders a link) or `onClick` (renders a button).
   * Do not put other buttons or links inside an interactive card.
   */
  interactive?: boolean;
  href?: string;
  onClick?: () => void;
  /**
   * Accessible name (aria-label); without it the name is the card's text. It must start with the card's visible text
   * (WCAG 2.5.3), so a short label only suits a card that shows little more than that text.
   */
  label?: string;
  className?: string;
  children?: ReactNode;
}

function CardHeader(
  p: Pick<CardProps, 'title' | 'description' | 'actions' | 'headingLevel'> & { titleId: string },
) {
  if (!p.title && !p.actions) return null;
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 p-4 pb-0 sm:p-6 sm:pb-0">
      <div className="min-w-0">
        {p.title &&
          createElement(
            `h${p.headingLevel ?? 2}`,
            { id: p.titleId, className: 'text-title font-semibold tracking-[-0.01em]' },
            p.title,
          )}
        {p.description && <p className="mt-0.5 text-caption text-fg-muted">{p.description}</p>}
      </div>
      {p.actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{p.actions}</div>}
    </header>
  );
}

/**
 * Content card: solid white (slate in dark) with a 1 % sheen, 12 px radius, a 1 px hairline and the soft two-layer
 * shadow, no blur; 24 px padding (16 at 360). A plain card does not react to the pointer; `interactive` adds the
 * clickable affordances. Never place a concentric-circle graphic behind it.
 */
export function Card(props: CardProps) {
  const { flush, interactive, href, onClick, className, children } = props;
  const titleId = useId();
  const Tag: ElementType = interactive ? (href ? 'a' : onClick ? 'button' : 'section') : 'section';
  const clickable = Tag !== 'section';
  return (
    <Tag
      aria-label={props.label}
      aria-labelledby={props.label || !props.title ? undefined : titleId}
      href={Tag === 'a' ? href : undefined}
      type={Tag === 'button' ? 'button' : undefined}
      onClick={Tag === 'button' ? onClick : undefined}
      className={cx(
        'glass-card min-w-0 rounded-card text-fg',
        clickable && 'ui-clickable ui-focus relative block w-full cursor-pointer text-start',
        className,
      )}
    >
      <CardHeader {...props} titleId={titleId} />
      <div className={cx(!flush && 'p-4 sm:p-6')}>
        <OnSurfaceContext.Provider value>{children}</OnSurfaceContext.Provider>
      </div>
      {clickable && (
        <Icon
          name="arrow-up-right"
          size={16}
          className="pointer-events-none absolute end-4 top-4 text-fg-muted"
        />
      )}
    </Tag>
  );
}
