'use client';

import Link from 'next/link';
import { Button, EmptyState, Tag, linkClass } from '@innovo/ui';
import type { LogType, MonthEndSnapshot, MonthStatus } from '@innovo/contracts';
import { Refreshing } from '@/shared/navigation';
import { KpiLedger, LedgerSkeleton, formatDate, formatMonth, ledgerOf } from '@/shared/kpi';
import { ReportBoundary } from '@/shared/project';
import { useLiveKpis, useSnapshot, useSnapshotVersions } from '../hooks/use-progress';
import { progressMessages } from '../messages';
import { monthEndHref } from '../month-end/month-end-link';
import { ChangeSince } from '../month-end/change-since';
import { WrittenReport } from '../month-end/written-report';
import { Comparison } from './comparison';
import { ExportButtons } from './export-buttons';
import { ProgressTable } from './progress-table';
import { ClosedFigures, ClosedSubcontractors, SnapshotFacts } from './snapshot-tables';
import { VersionHistory } from './version-history';

const text = progressMessages.detail;

export interface MonthDetailProps {
  projectId: string;
  projectCode: string;
  month: MonthStatus;
  logType: LogType;
  /** Closed months other than this one, for the comparison. */
  otherClosed: readonly MonthStatus[];
  version: number | null;
  compare: string | null;
  onVersion: (version: number | null) => void;
  onCompare: (month: string | null) => void;
  canClose: boolean;
}

export interface MonthHeadProps extends Pick<
  MonthDetailProps,
  'projectId' | 'month' | 'logType' | 'version' | 'canClose'
> {
  /** The month was just closed: the frozen ledger's rules draw once (the month seal). */
  sealing?: boolean;
}

function LiveHead({ projectId, logType }: MonthHeadProps) {
  const live = useLiveKpis(projectId, logType, true);
  if (!live.data) return live.isLoading ? <LedgerSkeleton /> : null;
  return <KpiLedger ledger={ledgerOf(live.data)} variant="light" />;
}

/** The way to the Month-end page, where a month is checked, written up and closed. */
function NotClosed({ projectId, month, canClose }: MonthHeadProps) {
  return (
    <EmptyState
      title={text.notClosedTitle}
      description={`${text.notClosedDescription}${canClose ? ` ${text.notClosedAdmin}` : ''}`}
      graphic={false}
      action={
        canClose ? (
          <Link href={monthEndHref(projectId, month.month)} prefetch={false} className={linkClass}>
            {progressMessages.months.close}
          </Link>
        ) : undefined
      }
    />
  );
}

/** The frozen month's ledger: each value carries the 1 px rule of a closed month (ADR-0010). */
function ClosedHead({ projectId, month, logType, version, sealing }: MonthHeadProps) {
  const snapshot = useSnapshot(projectId, month.month, logType, version ?? undefined);
  if (!snapshot.data) return snapshot.isLoading ? <LedgerSkeleton /> : null;
  return (
    <KpiLedger ledger={ledgerOf(snapshot.data.kpis)} variant="light" frozen settle={sealing} />
  );
}

/**
 * The top of the chosen month, above the month axis: the light KPI ledger (live, or frozen for a closed month), or the
 * "not closed" state. Loading errors are reported once, by the detail below.
 */
export function MonthHead(props: MonthHeadProps) {
  const { month } = props;
  if (month.state === 'LIVE') return <LiveHead {...props} />;
  if (month.state === 'NOT_CLOSED') return <NotClosed {...props} />;
  return <ClosedHead {...props} />;
}

function LiveDetail(props: MonthDetailProps) {
  const { projectId, logType, month } = props;
  const live = useLiveKpis(projectId, logType, true);
  return (
    <ReportBoundary isLoading={live.isLoading} error={live.error} onRetry={live.retry}>
      {live.data && (
        <>
          <ProgressTable progress={live.data.monthlyProgress} />
          <Comparison
            projectId={projectId}
            logType={logType}
            current={{
              label: progressMessages.comparison.live(formatMonth(month.month)),
              kpis: live.data,
            }}
            candidates={props.otherClosed}
            compare={props.compare}
            onCompare={props.onCompare}
          />
        </>
      )}
    </ReportBoundary>
  );
}

interface OlderVersionProps {
  version: number | null;
  latest: number | undefined;
  onShowLatest: () => void;
}

/** Shown while an earlier version of the month is on screen. */
function OlderVersionNotice({ version, latest, onShowLatest }: OlderVersionProps) {
  if (version === null || latest === undefined || version === latest) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-3 text-sm">
      {progressMessages.versions.older(version, latest)}
      <Button size="sm" variant="secondary" onClick={onShowLatest}>
        {progressMessages.versions.showLatest}
      </Button>
    </p>
  );
}

/** A month closed at go-live says so: its figures were made later, from the log of that day (ADR-0010 A5). */
function ReconstructedNotice({ snapshot }: { snapshot: MonthEndSnapshot }) {
  if (snapshot.trigger !== 'BASELINE') return null;
  return (
    <div className="space-y-1">
      <Tag tone="neutral" icon="clock">
        {progressMessages.versions.baseline}
      </Tag>
      <p className="max-w-prose text-sm text-fg-muted">{progressMessages.versions.baselineHint(formatDate(snapshot.closedAt.slice(0, 10)))}</p>
    </div>
  );
}

function ClosedDetail(props: MonthDetailProps) {
  const { projectId, projectCode, month, logType, version } = props;
  const snapshot = useSnapshot(projectId, month.month, logType, version ?? undefined);
  const versions = useSnapshotVersions(projectId, month.month, logType);
  const latest = versions.data?.[0]?.version;
  const shown = snapshot.data;
  return (
    <ReportBoundary isLoading={snapshot.isLoading} error={snapshot.error} onRetry={snapshot.retry}>
      {shown && (
        <Refreshing busy={snapshot.refreshing === true} className="space-y-4">
          <OlderVersionNotice version={version} latest={latest} onShowLatest={() => props.onVersion(null)} />
          <ReconstructedNotice snapshot={shown} />
          <ExportButtons projectId={projectId} projectCode={projectCode} month={month.month} logType={logType} />
          <SnapshotFacts snapshot={shown} />
          <ClosedFigures snapshot={shown} />
          <ChangeSince projectId={projectId} month={month.month} logType={logType} />
          <WrittenReport projectId={projectId} month={month.month} />
          <ProgressTable progress={shown.monthlyProgress} />
          <ClosedSubcontractors rows={shown.subcontractors} />
          {versions.data && (
            <VersionHistory versions={versions.data} shown={shown.version} onShow={(v) => props.onVersion(v)} />
          )}
          <Comparison
            projectId={projectId}
            logType={logType}
            current={{ label: formatMonth(month.month), kpis: shown.kpis }}
            candidates={props.otherClosed}
            compare={props.compare}
            onCompare={props.onCompare}
          />
        </Refreshing>
      )}
    </ReportBoundary>
  );
}

/** The chosen month below the axis: the live table, or the frozen month-end report (nothing for a month not closed). */
export function MonthDetail(props: MonthDetailProps) {
  const { month } = props;
  if (month.state === 'NOT_CLOSED') return null;
  return (
    <section aria-label={formatMonth(month.month)} className="min-w-0 space-y-4">
      {month.state === 'LIVE' && <LiveDetail {...props} />}
      {month.state === 'CLOSED' && <ClosedDetail {...props} />}
    </section>
  );
}
