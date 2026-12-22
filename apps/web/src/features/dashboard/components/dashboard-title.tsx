import type { ReactNode } from 'react';
import { ProjectThumb, TitleBlock, formatCount, formatMonth } from '@innovo/ui';
import type { KpiSummary, LogType, Project, ProjectSummary } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { dashboardMessages } from '../messages';
import { latestCell, projectCells } from './project-facts';

const text = dashboardMessages.portfolio;

/** A quiet dash while the figures load. */
const pending = <span aria-hidden="true" className="opacity-60">–</span>;

interface PortfolioTitleProps {
  /** The active projects of the portfolio (pending ones are the administrators' business, archived ones are done). */
  activeProjects: number | undefined;
  logType: LogType;
  /** The figures: their report month and total; undefined while loading. */
  kpis: KpiSummary | undefined;
}

/**
 * The header of the All projects dashboard: a compact title block, "All projects" as the h1, with the active projects,
 * the log in view, the latest submittals (the base of every rate) and the report month. No photo carousel: the KPI
 * strip and the first charts stay above the fold on a 768 px laptop.
 */
export function PortfolioTitle({ activeProjects, logType, kpis }: PortfolioTitleProps) {
  const month = kpis?.monthlyProgress.reportMonth;
  return (
    <TitleBlock
      title={text.title}
      cells={[
        { id: 'active', label: text.activeProjects, value: activeProjects === undefined ? pending : formatCount(activeProjects) },
        latestCell(kpis?.tiles.total, logTypeLabel(logType)),
        { id: 'month', label: text.reportMonth, value: month ? formatMonth(month) : pending },
      ]}
    />
  );
}

interface ProjectTitleProps {
  summary: ProjectSummary;
  /** The project's settings (review days, target, files); undefined while they load. */
  project: Project | undefined;
  logType: LogType;
  kpis: KpiSummary | undefined;
}

/** The project's photo as a 48 px thumbnail beside the title block (the code tile when it has none). Decorative. */
function Thumb({ summary, project }: Pick<ProjectTitleProps, 'summary' | 'project'>): ReactNode {
  const image = project?.image ?? summary.image;
  return (
    <ProjectThumb
      photoUrl={image?.thumbUrl ?? null}
      {...(image ? { focal: { x: image.focalX * 100, y: image.focalY * 100 } } : {})}
      code={summary.code}
      size="lg"
    />
  );
}

/**
 * The header of a project's dashboard: a compact title block with the project code, the name as the h1 and the facts
 * the page is judged by, and the project's photo as a small thumbnail (no photo banner).
 */
export function ProjectTitle({ summary, project, logType, kpis }: ProjectTitleProps) {
  const cells = projectCells({
    client: project?.client ?? summary.client,
    project,
    logType,
    logName: logTypeLabel(logType),
    total: kpis?.tiles.total,
  });
  return (
    <TitleBlock
      leading={<Thumb summary={summary} project={project} />}
      code={summary.code}
      title={summary.name}
      cells={cells}
    />
  );
}
