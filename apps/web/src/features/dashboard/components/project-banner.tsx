import type { ReactNode } from 'react';
import { ProjectHero } from '@innovo/ui';
import type { KpiSummary, LogType, Project, ProjectSummary } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { heroImage } from '../lib/hero-image';
import { dashboardMessages } from '../messages';
import { ProjectFacts } from './project-facts';

const text = dashboardMessages.banner;

interface ProjectBannerProps {
  summary: ProjectSummary;
  /** The project's settings (review days, target, files); undefined while they load. */
  project: Project | undefined;
  /** The one log on the page (D40): named in the subtitle, its file's saved time in the facts. */
  logType: LogType;
  logName: string;
  /** The figures: their report month heads the banner, their total leads the facts; undefined while loading. */
  kpis: KpiSummary | undefined;
}

/**
 * "Palm Developments · Shop Drawings register", or "Shop Drawings register" when the file names no client. The dot stays
 * at the end of its line when the subtitle wraps (never starting the second line).
 */
function subtitle(client: string | null, logName: string): ReactNode {
  const register = `${logName} ${text.registerSuffix}`;
  if (!client) return register;
  return (
    <>
      <span className="whitespace-nowrap">{client} ·</span> {register}
    </>
  );
}

/**
 * The project dashboard header (D43): the project's photo banner (photo at its focal point, dark fade, code badge, month
 * chip, the project name as the page's h1, client and log as the subtitle; a brand-ring banner without a photo) with the
 * facts the page is judged by as its last line (audit D54: no separate fact strip). The log switch and filters stay in the toolbar under the ledger.
 */
export function ProjectBanner({ summary, project, logType, logName, kpis }: ProjectBannerProps) {
  const month = kpis?.monthlyProgress.reportMonth;
  return (
    <ProjectHero
      className="mb-4"
      {...heroImage(project?.image ?? summary.image)}
      code={summary.code}
      monthLabel={month ? formatMonth(month) : undefined}
      title={summary.name}
      subtitle={subtitle(project?.client ?? summary.client, logName)}
      facts={<ProjectFacts project={project} logType={logType} logName={logName} total={kpis?.tiles.total} />}
    />
  );
}
