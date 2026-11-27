import { PhotoFacts, type PhotoFact } from '@innovo/ui';
import type { LogType, Project } from '@innovo/contracts';
import { formatSavedShort } from '@/shared/kpi';
import { formatCount, formatPercent } from '@/shared/project';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.titleBlock;

/** "19 Oct 09:00" (the zone is in the label): when the current file of the log in view was saved; "No file yet" without one. */
function savedTime(project: Project, logType: LogType): string {
  const file = project.sourceFiles[logType];
  return file ? formatSavedShort(file.lastModified) : text.noFile;
}

interface ProjectFactsProps {
  /** The project's settings (review days, target, files); undefined while they load. */
  project: Project | undefined;
  /** The one log on the page (D40): its file's saved time is shown. */
  logType: LogType;
  logName: string;
  /** Latest submittals in the current figures (the base of every summary rate); undefined while loading. */
  total: number | undefined;
}

/** While the settings load: a quiet dash on the photo (a light skeleton bar would flash on the dark fade). */
const pending = <span aria-hidden="true" className="opacity-60">–</span>;

/** The latest submittals in the figures, with the log they are of. */
function latest(total: number | undefined, logName: string): PhotoFact {
  return {
    id: 'latest',
    label: text.latest,
    testId: 'kpi-total',
    value: (
      <>
        {total === undefined ? pending : <span data-testid="kpi-total-value">{formatCount(total)}</span>}
        {' · '}
        <span data-testid="dashboard-log">{logName}</span>
      </>
    ),
  };
}

/**
 * The facts the project dashboard is judged by, folded into the photo banner (audit D54: the ruled strip under the
 * banner was a third surface type): latest submittals of the log in view, review days, rejection target and when the
 * Excel file of the log was saved (its label names the time zone, once for the page). Values are the project's
 * settings and the API's figures, only formatted.
 */
export function ProjectFacts({ project, logType, logName, total }: ProjectFactsProps) {
  const facts: PhotoFact[] = [
    latest(total, logName),
    {
      id: 'review',
      label: text.reviewDays,
      value: project ? text.reviewDaysValue(project.reviewDaysRev0, project.reviewDaysResubmission) : pending,
    },
    { id: 'target', label: text.target, value: project ? formatPercent(project.settings.rejectionTarget) : pending },
    { id: 'saved', label: text.saved, value: project ? savedTime(project, logType) : pending },
  ];
  return <PhotoFacts label={text.label} facts={facts} />;
}
