import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { Breadcrumbs, type Crumb, type LinkComponent } from './breadcrumbs';

export interface PageHeaderProps {
  /** The page title (the one h1). */
  title: string;
  /** Project name or one line of context, 14 px muted. */
  subtitle?: string;
  /**
   * A chip (or a short tag row) beside the h1 on the title's baseline, e.g. a project's status chip on Project
   * settings. It wraps under the title when the row is too narrow. Keep it to one chip: actions go in `actions`.
   */
  meta?: ReactNode;
  /** Buttons at the inline end of the title row (they wrap under the title on phones). All 44 px tall. */
  actions?: ReactNode;
  /**
   * The trail above the title, on child pages only (Import and sync > Files > the file). The last step is this page;
   * it is marked aria-current="page". Replaces hand-made back links.
   */
  breadcrumbs?: readonly Crumb[];
  /** Renders the breadcrumb links (pass the router's Link). Default a plain anchor. */
  linkComponent?: LinkComponent;
  className?: string;
}

/**
 * The one page header: optional breadcrumbs, title 24 / 600 in a 44 px row, subtitle 14 muted, actions at the end; no
 * outer margin. The title row is the same with or without a subtitle or actions, so the h1 never moves between pages.
 * Dashboard, Register, Lessons and every other screen use it, so titles and actions never differ by a few pixels.
 * The colour comes from the theme text token, so it is readable in both themes.
 */
export function PageHeader({ title, subtitle, meta, actions, breadcrumbs, linkComponent, className }: PageHeaderProps) {
  return (
    <header
      className={cx(
        // Top-aligned: with centring, a title without a subtitle sat 6 px lower than one with a subtitle.
        'flex flex-col gap-3 text-fg sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-x-4',
        className,
      )}
    >
      <div className="min-w-0">
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} linkComponent={linkComponent} />}
        {/* 44 px like the action buttons, so the h1 sits at the same height on every page and level with them. */}
        <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1" data-testid="page-header-title-row">
          <h1 className="ui-page-title min-w-0 wrap-anywhere text-page font-semibold tracking-[-0.02em] text-fg">{title}</h1>
          {meta && (
            <div className="ui-page-header-meta flex shrink-0 items-center gap-2" data-testid="page-header-meta">
              {meta}
            </div>
          )}
        </div>
        {subtitle && <p className="mt-1 text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
