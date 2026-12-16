import Link from 'next/link';
import type { KpiSummary } from '@innovo/contracts';
import { linkClass } from '@innovo/ui';
import type { ReportFilters } from '@/shared/filters';
import { formatCount } from '@/shared/project';
import { registerHref } from '../lib/look-ahead';
import { lookAheadMessages as text } from '../messages';

interface LateLinksProps {
  kpis: KpiSummary;
  projectId: string | null;
  filters: ReportFilters;
}

/** What is already past its date is not ahead any more, so it is named here with the way to it in the register. */
export function LateLinks({ kpis, projectId, filters }: LateLinksProps) {
  const { lateVsPlan, overdue } = kpis.tiles;
  if (lateVsPlan.count === 0 && overdue.count === 0) return null;
  return (
    <section aria-label={text.late.label} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="text-sm font-medium">{text.late.label}</h2>
      {lateVsPlan.count > 0 && (
        <Link href={registerHref(projectId, filters, { lateVsPlan: true })} className={linkClass}>
          {text.late.submit(formatCount(lateVsPlan.count))}
        </Link>
      )}
      {overdue.count > 0 && (
        <Link href={registerHref(projectId, filters, { overdue: true })} className={linkClass}>
          {text.late.back(formatCount(overdue.count))}
        </Link>
      )}
    </section>
  );
}
