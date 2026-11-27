import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { entranceStep } from '../page-entrance/page-entrance';

export interface TitleBlockCell {
  /** 11 / 600 caps label above the value ("Review days", "Excel saved"). */
  label: string;
  /** 14 / 500 value ("Rev 0 14 · Resub 7"); values come from the API, formatted with lib/format. */
  value: ReactNode;
  /** Stable key (default: the label). */
  id?: string;
}

export interface TitleBlockProps {
  /** The H1 (28 / 600): the project name or the file name. */
  title: string;
  /** Overline above the title ("Project", "File"). */
  overline?: string;
  /** Code tag before the title (13 / 600 in a 4 px tag), e.g. the Project Code "i128". */
  code?: string;
  cells: readonly TitleBlockCell[];
  /** Page actions at the end (Undo import, More menu). */
  actions?: ReactNode;
  className?: string;
}

/**
 * Page header as a drawing title block (section 14.3): a ruled strip of cells divided by 1 px hairlines; labels 11 caps
 * muted above values 14 / 500. Title and actions on the first row; the cells on their own ruled row, as many columns of
 * >= 9.5rem as fit (two at 360). The code and title carry
 * `data-shared` (project-code / project-name) so a View Transition can morph a row into them. Cells enter 30 ms apart.
 */
export function TitleBlock({ title, overline, code, cells, actions, className }: TitleBlockProps) {
  return (
    <header className={cx('ui-title-block', className)}>
      <div className="ui-tb-lead min-w-0" {...entranceStep('title', { index: 0 })}>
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
      <dl className="ui-tb-cells">
        {cells.map((cell, i) => (
          <div key={cell.id ?? cell.label} className="ui-tb-cell" {...entranceStep('title', { index: i + 1 })}>
            <dt className="ui-overline">{cell.label}</dt>
            <dd className="m-0 mt-1 min-w-0 break-words text-sm font-medium text-fg">{cell.value}</dd>
          </div>
        ))}
      </dl>
      {actions && <div className="ui-tb-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
