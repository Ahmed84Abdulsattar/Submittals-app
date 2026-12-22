'use client';

import type { LogType } from '@innovo/contracts';
import { FilterRow } from '@innovo/ui';
import type { ReactNode } from 'react';
import { LogSwitch } from './log-switch';
import { ProjectSelect, type ProjectSelectProps } from './project-select';
import { useCompactFilters } from './use-compact';

/** The box of every control row: the same height and inset on every page (the report filter bar adds its sticky glass). */
export const CONTROL_ROW_BOX = 'min-h-14 rounded-2xl px-3 py-2';

export interface ControlRowProps {
  /** Accessible name of the row. */
  label: string;
  /** Only on pages outside the scope bar (e.g. Rows to review); scoped pages choose the project there (ADR-0026). */
  project?: ProjectSelectProps;
  /** Only on pages outside the scope bar. */
  log?: { value: LogType; options: readonly LogType[]; onChange: (logType: LogType) => void };
  /** The page's own controls after the log, in this order: the date or period, then the search. */
  children?: ReactNode;
  /** The row end: "Filters", then the page's actions. */
  end?: ReactNode;
}

/**
 * The one control row of a page that is not a filtered report (Progress, Packages, Log changes): the page's
 * period or search, then filters and actions at the end. The same parts, order, heights, labels and wrapping as
 * `ReportFilterBar`, which is this row plus the shared filters, their panel and chips.
 */
export function ControlRow({ label, project, log, children, end }: ControlRowProps) {
  const compact = useCompactFilters();
  return (
    <section aria-label={label} className={CONTROL_ROW_BOX}>
      <FilterRow trailing={end}>
        {project && <ProjectSelect {...project} />}
        {log && <LogSwitch value={log.value} options={log.options} onChange={log.onChange} compact={compact} />}
        {children}
      </FilterRow>
    </section>
  );
}
