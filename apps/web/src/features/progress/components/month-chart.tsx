'use client';

import type { LogType, MonthStatus } from '@innovo/contracts';
import { MonthlyProgressChart } from '@/shared/kpi';
import { ReportBoundary } from '@/shared/project';
import { useLiveKpis } from '../hooks/use-progress';
import { usePlotBox, type PlotBox } from '../hooks/use-plot-box';
import { progressMessages } from '../messages';
import { MonthAxis } from './month-axis';

const text = progressMessages.axis;

export interface MonthChartProps {
  projectId: string;
  logType: LogType;
  statuses: readonly MonthStatus[];
  selected: string | null;
  onSelect: (month: string) => void;
  sealed?: string | null;
}

/**
 * The selected month's column: a full-height 6 % band over the plot that slides with `--spring-settle` (500 ms) when
 * another month is picked. Reduced motion: it moves at once.
 */
function SelectedBand({ box, index, count }: { box: PlotBox; index: number; count: number }) {
  if (index < 0 || count === 0) return null;
  const column = box.width / count;
  return (
    <span
      aria-hidden="true"
      data-testid="month-band"
      className="pointer-events-none absolute start-0 rounded-md bg-fg/6 transition-transform duration-500 ease-(--spring-settle) motion-reduce:transition-none"
      style={{
        top: box.top,
        height: box.height,
        width: column,
        transform: `translateX(${box.start + index * column}px)`,
      }}
    />
  );
}

/**
 * The live 12-month chart whose own month axis is the page's selector (v4 14.3 Progress, audit D54): the month buttons
 * replace the chart's tick labels inside the card, so there is one axis, and picking a month never moves the months
 * under the pointer. The chart is live; a closed month's frozen figures are its report.
 */
export function MonthChart({ projectId, logType, statuses, selected, onSelect, sealed }: MonthChartProps) {
  const live = useLiveKpis(projectId, logType, true);
  const [wrapper, box] = usePlotBox<HTMLDivElement>();
  const columns = live.data?.monthlyProgress.months.map((m) => m.month) ?? [];
  // Audit D54: the chart's own month axis is the selector (inside the card), not a second strip under it.
  const axis = <MonthAxis {...{ columns, statuses, selected, onSelect, sealed }} />;
  return (
    <ReportBoundary isLoading={live.isLoading} error={live.error} onRetry={live.retry}>
      {live.data && (
        <div ref={wrapper} className="relative">
          <MonthlyProgressChart progress={live.data.monthlyProgress} title={text.chartTitle} description={text.chartDescription} axis={axis} />
          {box && <SelectedBand box={box} index={columns.indexOf(selected ?? '')} count={columns.length} />}
        </div>
      )}
    </ReportBoundary>
  );
}
