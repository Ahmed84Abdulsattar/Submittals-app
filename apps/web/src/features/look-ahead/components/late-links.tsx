import Link from 'next/link';
import type { KpiSummary } from '@innovo/contracts';
import { formatCount, linkClass } from '@innovo/ui';
import type { ReportFilters } from '@/shared/filters';
import { figureHref } from '@/shared/kpi';
import { lookAheadMessages as text } from '../messages';

interface LateLinksProps {
  kpis: KpiSummary;
  projectId: string | null;
  filters: ReportFilters;
}

/** The overdue rows by how late they are; the counts add up to the overdue figure, and each opens its rows. */
function OverdueAges({ kpis, projectId, filters }: LateLinksProps) {
  return (
    <ul aria-label={text.late.ages} className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 lg:max-w-3xl">
      {(kpis.overdueAges ?? []).map(({ from, to, count }) => {
        const body = (
          <>
            {/* The range first and the count on its own line: "1" beside "31 days or more" would read as 131 days. */}
            <span className="block text-sm text-fg-muted">{text.late.age(from, to)}</span>
            <span className="sr-only">: </span>
            <span className="block text-lg font-semibold tabular-nums">{formatCount(count)}</span>
          </>
        );
        const box = 'block min-h-11 rounded-xl border border-edge-tint px-3 py-2';
        return (
          <li key={from}>
            {count === 0 ? (
              <span className={box}>{body}</span>
            ) : (
              <Link href={figureHref(projectId, filters, { overdueMin: from, overdueMax: to })} className={`${box} ui-focus ui-press bg-tint hover:bg-tint-hover`}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What is already past its date is not ahead any more, so it is named here with the way to it in the register. */
export function LateLinks({ kpis, projectId, filters }: LateLinksProps) {
  const { lateVsPlan, overdue } = kpis.tiles;
  if (lateVsPlan.count === 0 && overdue.count === 0) return null;
  return (
    <section aria-label={text.late.label} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-sm font-medium">{text.late.label}</h2>
        {lateVsPlan.count > 0 && (
          <Link href={figureHref(projectId, filters, { lateVsPlan: true })} className={linkClass}>
            {text.late.submit(formatCount(lateVsPlan.count))}
          </Link>
        )}
        {overdue.count > 0 && (
          <Link href={figureHref(projectId, filters, { overdue: true })} className={linkClass}>
            {text.late.back(formatCount(overdue.count))}
          </Link>
        )}
      </div>
      {overdue.count > 0 && <OverdueAges {...{ kpis, projectId, filters }} />}
    </section>
  );
}
