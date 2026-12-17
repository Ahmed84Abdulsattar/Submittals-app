import type { DashboardComparison, FileDetail } from '@innovo/contracts';
import { Icon } from '@innovo/ui';
import { excelCheckText, formatExcelFigure } from '@/shared/project';
import { detailMessages } from '../messages';

const m = detailMessages.excelCheck;

const cell = 'py-1.5 pe-4 text-start';

/** Excel and app side by side; only the figures worth a look (they differ, or Excel saved no value). */
function ComparisonTable({ rows }: { rows: readonly DashboardComparison[] }) {
  return (
    <table className="w-full max-w-md text-sm">
      <caption className="sr-only">{m.caption}</caption>
      <thead>
        <tr className="border-b border-hair text-xs text-fg-muted">
          {[m.figure, m.excel, m.app].map((h) => (
            <th key={h} scope="col" className={`${cell} font-semibold`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.figure} className="border-b border-hair last:border-0">
            <th scope="row" className={`${cell} font-normal`}>
              {excelCheckText.figures[r.figure]}
            </th>
            <td className={`${cell} tabular-nums`}>{r.excel === null ? m.notSaved : formatExcelFigure(r.figure, r.excel)}</td>
            <td className={`${cell} tabular-nums`}>{formatExcelFigure(r.figure, r.app)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function hintOf(file: FileDetail, result: 'AGREES' | 'DIFFERS' | 'NOT_SAVED'): string {
  if (result === 'NOT_SAVED') return m.notSavedHint;
  if (result === 'AGREES') return m.agreesHint;
  return file.rowsToReview > 0 ? m.reviewHint(file.rowsToReview) : m.differsHint;
}

/** "Agrees with the Excel Dashboard" (ADR-0027), or the figures that differ with both values. Nothing for an old-format file. */
export function ExcelCheckSection({ file }: { file: FileDetail }) {
  const check = file.dashboardCheck;
  if (check === null) return null;
  const rows = check.figures.filter((f) => f.agrees === false || (f.agrees === null && f.excel === null));
  return (
    <section aria-labelledby="excel-check" className="space-y-3">
      <h2 id="excel-check" className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
        {m.title}
      </h2>
      <p className="flex items-start gap-2 text-sm font-semibold" data-testid="excel-check-result">
        <Icon name={check.result === 'AGREES' ? 'check' : check.result === 'DIFFERS' ? 'alert' : 'info'} size={16} className="mt-0.5 shrink-0" />
        {excelCheckText.results[check.result]}
      </p>
      <p className="max-w-prose text-sm text-fg-muted">{hintOf(file, check.result)}</p>
      {check.result === 'DIFFERS' && <ComparisonTable rows={rows} />}
    </section>
  );
}
