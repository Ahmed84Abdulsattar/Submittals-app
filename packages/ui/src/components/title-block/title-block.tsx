import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';

export interface TitleBlockCell {
  /** 12 / 500 sentence-case label above the value ("Review days", "Excel saved"). */
  label: string;
  /** 14 / 500 value ("Rev 0 14 · Resub 7"); values come from the API, formatted with lib/format. */
  value: ReactNode;
  /** Stable key (default: the label). */
  id?: string;
}

export interface TitleBlockProps {
  /** The H1 (24 / 600): the project name or the file name. */
  title: string;
  /** Overline above the title ("Project", "File"). */
  overline?: string;
  /** Code tag before the title (12 / 600 in a 4 px tag), e.g. the Project Code "i128". */
  code?: string;
  /** Shown at the inline start of the title, centred on the overline + title lines (e.g. a 56 px project thumbnail). */
  leading?: ReactNode;
  cells: readonly TitleBlockCell[];
  /** Page actions at the end (Undo import, More menu). */
  actions?: ReactNode;
  className?: string;
}

/** Overline, then the code tag and the H1 on one line. */
function TitleLines({ title, overline, code }: Pick<TitleBlockProps, 'title' | 'overline' | 'code'>) {
  return (
    <div className="min-w-0">
      {overline && <p className="ui-overline m-0">{overline}</p>}
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        {code && (
          <span data-shared="project-code" className="ui-code-tag">
            {code}
          </span>
        )}
        <h1 data-shared="project-name" className="ui-page-title m-0 min-w-0 break-words">
          {title}
        </h1>
      </div>
    </div>
  );
}

/**
 * Page header as a drawing title block: a ruled strip of cells divided by 1 px hairlines; labels 12 / 500 muted above
 * values 14 / 500. Leading slot, title and actions on the first row; the cells on their own ruled row, as many columns
 * of >= 9.5rem as fit (two at 360). The code and title carry `data-shared` (project-code / project-name) so a View
 * Transition can morph a row into them.
 */
export function TitleBlock({ title, overline, code, cells, actions, leading, className }: TitleBlockProps) {
  return (
    <header className={cx('ui-title-block', className)}>
      <div className="ui-tb-lead flex min-w-0 items-center gap-4">
        {leading && (
          <div className="shrink-0" data-testid="title-block-leading">
            {leading}
          </div>
        )}
        <TitleLines title={title} overline={overline} code={code} />
      </div>
      <dl className="ui-tb-cells">
        {cells.map((cell) => (
          <div key={cell.id ?? cell.label} className="ui-tb-cell">
            <dt className="ui-overline">{cell.label}</dt>
            <dd className="m-0 mt-1 min-w-0 break-words text-sm font-medium text-fg">{cell.value}</dd>
          </div>
        ))}
      </dl>
      {actions && <div className="ui-tb-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
