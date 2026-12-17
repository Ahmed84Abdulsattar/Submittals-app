import { useRouter } from 'next/navigation';
import { Card } from '@innovo/ui';
import { formatCount } from '@/shared/project';
import type { ProjectRow } from '../lib/project-order';
import { dashboardMessages } from '../messages';
import { FIGURES, ProjectName, RateCell, type RowLinks } from './project-row-cells';

const text = dashboardMessages.projects;

/** Phones (< 768 px, spec 4.3): one clickable card per project instead of a sideways-scrolling table. */
export function StackedRows({ rows, links }: { rows: readonly ProjectRow[]; links: RowLinks }) {
  const router = useRouter();
  return (
    <ul aria-label={text.caption} className="flex flex-col gap-4">
      {rows.map((r) => (
        <li key={r.projectId}>
          <Card interactive onClick={() => router.push(links.hrefOf(r))}>
            <div className="space-y-3 text-start">
              <div className="flex items-start justify-between gap-3 pe-6">
                <ProjectName row={r} links={links} asText />
                <span className="shrink-0 text-sm tabular-nums">{text.count(formatCount(r.tiles.total))}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {FIGURES.map((f) => (
                  <div key={f.id}>
                    <dt className="text-xs text-ink-muted">{text[f.id]}</dt>
                    <dd>
                      <RateCell figure={r.tiles[f.id]} total={f.ofTotal ? r.tiles.total : undefined} color={f.color} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
