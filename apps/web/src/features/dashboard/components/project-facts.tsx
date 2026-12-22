import { formatCount, formatDateTime, formatPercentTrim, type TitleBlockCell } from '@innovo/ui';
import type { ExcelAge, LogType, Project } from '@innovo/contracts';
import { differenceText, differencesOf, excelCheckText } from '@/shared/project';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.titleBlock;

/** The old-format file the log runs on (the newest of the active ones): always uploaded by hand. */
function oldFormatFile(project: Project, logType: LogType) {
  return project.sourceFiles.legacy
    .filter((f) => f.logType === logType && f.status === 'ACTIVE')
    .sort((a, b) => b.lastModified.localeCompare(a.lastModified))[0];
}

/**
 * "9 days ago" beside the saved time; on amber with a mark once the file is older than the project's number of days,
 * and says why for who cannot see the colour.
 */
function Age({ age, limit }: { age: ExcelAge; limit: number }) {
  if (!age.old) return <span data-testid="excel-age"> · {text.age(age.days)}</span>;
  return (
    <span
      data-testid="excel-age"
      title={text.ageOld(limit)}
      className="ms-1.5 inline-block rounded-sm border border-review bg-review-tint px-1.5 text-fg"
    >
      <span aria-hidden="true">! </span>
      {text.age(age.days)}
      <span className="sr-only">. {text.ageOld(limit)}</span>
    </span>
  );
}

/**
 * "19 Oct 09:00" (the zone is in the label): when the current file of the log in view was saved. An old-format log keeps no
 * saved time, so the fact says when it was uploaded; "No file yet" only for a log without any file.
 */
function savedFact(project: Project | undefined, logType: LogType): TitleBlockCell {
  if (project === undefined) return { id: 'saved', label: text.saved, value: pending };
  const file = project.sourceFiles[logType];
  if (file) {
    const age = project.excelAge[logType];
    const value = (
      <>
        <span>{formatDateTime(file.lastModified)}</span>
        {age && <Age age={age} limit={project.settings.excelAgeWarningDays} />}
      </>
    );
    return { id: 'saved', label: text.saved, value };
  }
  const old = oldFormatFile(project, logType);
  if (old) return { id: 'saved', label: text.uploaded, value: formatDateTime(old.lastModified) };
  return { id: 'saved', label: text.saved, value: text.noFile };
}

/**
 * "Agrees with the Excel Dashboard", or the figures that differ with both values, on amber (ADR-0027). No fact for a log that was
 * not compared: without a file, in the old format, or imported before the check existed.
 */
function checkFact(project: Project | undefined, logType: LogType): TitleBlockCell[] {
  const check = project?.dashboardCheck[logType] ?? null;
  if (check === null) return [];
  const result = excelCheckText.results[check.result];
  const value =
    check.result === 'DIFFERS' ? (
      <span className="inline-block rounded-sm border border-review bg-review-tint px-1.5 text-fg">
        <span aria-hidden="true">! </span>
        <span className="sr-only">{result}. </span>
        {differencesOf(check).map(differenceText).join(' · ')}
      </span>
    ) : (
      result
    );
  return [{ id: 'excel-check', label: text.excelCheck, value: <span data-testid="excel-check">{value}</span> }];
}

interface ProjectFactsProps {
  /** The client the file names (the summary's while the settings load); null when it names none. */
  client: string | null;
  /** The project's settings (review days, target, files); undefined while they load. */
  project: Project | undefined;
  /** The one log on the page (D40): its file's saved time is shown. */
  logType: LogType;
  logName: string;
  /** Latest submittals in the current figures (the base of every summary rate); undefined while loading. */
  total: number | undefined;
}

/** While the settings load: a quiet dash. */
const pending = <span aria-hidden="true" className="opacity-60">–</span>;

/** The latest submittals in the figures, with the log they are of. */
export function latestCell(total: number | undefined, logName: string): TitleBlockCell {
  return {
    id: 'latest',
    label: text.latest,
    value: (
      <span data-testid="kpi-total">
        {total === undefined ? pending : <span data-testid="kpi-total-value">{formatCount(total)}</span>}
        {' · '}
        <span data-testid="dashboard-log">{logName}</span>
      </span>
    ),
  };
}

/**
 * The cells of the project dashboard's title block, the facts the page is judged by: client, latest submittals of the
 * log in view, review days, rejection target and when the Excel file of the log was saved (its label names the time
 * zone, once for the page). Values are the project's settings and the API's figures, only formatted.
 */
export function projectCells({ client, project, logType, logName, total }: ProjectFactsProps): TitleBlockCell[] {
  return [
    ...(client ? [{ id: 'client', label: text.client, value: client }] : []),
    latestCell(total, logName),
    {
      id: 'review',
      label: text.reviewDays,
      value: project ? text.reviewDaysValue(project.reviewDaysRev0, project.reviewDaysResubmission) : pending,
    },
    { id: 'target', label: text.target, value: project ? formatPercentTrim(project.settings.rejectionTarget) : pending },
    savedFact(project, logType),
    ...checkFact(project, logType),
  ];
}
