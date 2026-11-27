import type { ReactNode } from 'react';
import Link from 'next/link';
import { ProjectHero, ProjectMosaic } from '@innovo/ui';
import type { KpiSummary, LogType, ProjectSummary } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { formatMonth } from '@/shared/kpi';
import { formatCount } from '@/shared/project';
import { heroImage } from '../lib/hero-image';
import { projectHref } from '../lib/project-link';
import { dashboardMessages } from '../messages';

const text = dashboardMessages;

/** Where the mosaic's "+n" tile goes when there are more active projects than tiles: the Projects list. */
const PROJECTS_HREF = '/projects';

interface PortfolioBannerProps {
  /** The portfolio's projects; only the ACTIVE ones are tiles (pending ones are admins' business, archived ones are done). */
  projects: readonly ProjectSummary[];
  /** The one log in view (D40): named in the subtitle and kept by every tile's link. */
  logType: LogType;
  /** The Project filter's value: '' for All projects, else the one project's id (D44). */
  selected: string;
  /** The figures: their report month heads the banner, their total is the caption's base; undefined while loading. */
  kpis: KpiSummary | undefined;
}

/** One unbreakable part with its trailing dot: a wrapped subtitle never starts a line with "·". */
function Part({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>;
}

interface CaptionProps {
  logName: string;
  chosen: string | undefined;
  /** Latest submittals in the figures (the base of every summary rate); undefined while loading. */
  total: number | undefined;
}

/**
 * "Shop Drawings · 1,695 latest submittals · Times in UTC": what the figures under the banner are of, folded into the
 * banner's subtitle (audit D54: it was an orphan caption 8 px under the banner). The time zone is said once per page.
 */
function Caption({ logName, chosen, total }: CaptionProps) {
  return (
    <span data-testid="kpi-total">
      <Part>
        <strong data-testid="dashboard-log">{logName}</strong> ·
      </Part>{' '}
      {chosen ? (
        <>
          <Part>{chosen} ·</Part>{' '}
        </>
      ) : null}
      {total !== undefined && (
        <>
          <Part>
            <strong data-testid="kpi-total-value">{formatCount(total)}</strong> {text.latestSuffix} ·
          </Part>{' '}
        </>
      )}
      <Part>{text.timeZone}</Part>
    </span>
  );
}

interface ChosenBannerProps {
  /** The chosen project; undefined while the project list loads (the brand surface, no other project's photo). */
  project: ProjectSummary | undefined;
  monthLabel: string | undefined;
  /** What the figures are of (log, project, total, time zone). */
  caption: ReactNode;
}

/**
 * D44: one project chosen in the Project filter = that project's photo fills the whole banner (cover at its focal
 * point), like the project dashboard; never the mosaic or another project's tile. The name is the page's h1.
 */
function ChosenBanner({ project, monthLabel, caption }: ChosenBannerProps) {
  return (
    <ProjectHero
      {...heroImage(project?.image)}
      code={project?.code ?? ''}
      monthLabel={monthLabel}
      title={project?.name ?? text.portfolioTitle}
      subtitle={
        <>
          <Part>{text.portfolioTitle} ·</Part> {caption}
        </>
      }
    />
  );
}

/**
 * The portfolio header (D43): for All projects, a mosaic of the active projects' photos, each tile opening its project on
 * the log in view (a project without a photo is a brand-ring tile with its code), headed "ALL PROJECTS · <month>", the
 * title "Portfolio" as the page's h1 and "n active projects · <log> · n latest submittals · Times in UTC" (what the
 * figures are of, folded in by D54). With one project chosen, only its photo (D44).
 */
export function PortfolioBanner({ projects, logType, selected, kpis }: PortfolioBannerProps) {
  const logName = logTypeLabel(logType);
  const month = kpis?.monthlyProgress.reportMonth;
  const monthLabel = month ? formatMonth(month) : undefined;
  const chosen = selected ? projects.find((p) => p.id === selected) : undefined;
  const caption = <Caption logName={logName} chosen={chosen?.name} total={kpis?.tiles.total} />;
  if (selected) return <ChosenBanner project={chosen} monthLabel={monthLabel} caption={caption} />;
  const active = projects.filter((p) => p.status === 'ACTIVE');
  const tiles = active.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    ...heroImage(p.image),
    href: projectHref(p.code, logType),
  }));
  const scope = active.length > 0 ? text.banner.activeProjects(active.length) : text.banner.noActiveProjects;
  return (
    <ProjectMosaic
      className="mb-4"
      tiles={tiles}
      eyebrow={text.banner.allProjects}
      monthLabel={monthLabel}
      title={text.portfolioTitle}
      subtitle={
        <>
          <Part>{scope} ·</Part> {caption}
        </>
      }
      linkComponent={Link}
      moreHref={PROJECTS_HREF}
    />
  );
}
