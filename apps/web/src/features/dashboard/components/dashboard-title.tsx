import { TitleBlock, formatCount, formatMonth } from '@innovo/ui';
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
 * the log in view, the latest submittals (the base of every rate) and the report month. The photo carousel sits
 * above it (`PortfolioHero`).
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

/**
 * The header of a project's dashboard: a compact title block with the project code, the name as the h1 and the facts
 * the page is judged by. The photo is the banner above it, so the block carries no thumbnail: the code shows once
 * here, as the tag beside the name.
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
      code={summary.code}
      title={summary.name}
      cells={cells}
    />
  );
}
