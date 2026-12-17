import Link from 'next/link';
import { useId, useState } from 'react';
import { Button, inlineLinkClass } from '@innovo/ui';
import type { ProjectRow } from '../lib/project-order';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.projects;

interface NoRowsLineProps {
  rows: readonly ProjectRow[];
  hrefOf: (row: ProjectRow) => string;
  /** While searching, the few projects found are named at once. */
  searching: boolean;
}

/**
 * Audit A14: a project without rows in this log would be a row of "– 0 of 0" at full weight in four columns. They are
 * counted in one muted line under the table instead; "Show" names them, each name opening its dashboard.
 */
export function NoRowsLine({ rows, hrefOf, searching }: NoRowsLineProps) {
  const [shown, setShown] = useState(false);
  const id = useId();
  if (rows.length === 0) return null;
  const open = shown || searching;
  return (
    <div data-testid="projects-no-rows" className="border-t border-row px-4 py-3 text-caption text-fg-muted sm:px-6">
      <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
        {text.noRows(rows.length)}
        {!searching && (
          <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={() => setShown((v) => !v)}>
            {open ? text.hide : text.show}
          </Button>
        )}
      </p>
      <p id={id} hidden={!open} className="m-0 mt-1 text-pretty">
        {open &&
          rows.map((r, i) => (
            <span key={r.projectId}>
              {i > 0 && ', '}
              <Link href={hrefOf(r)} className={inlineLinkClass}>
                {r.name}
              </Link>
            </span>
          ))}
      </p>
    </div>
  );
}
