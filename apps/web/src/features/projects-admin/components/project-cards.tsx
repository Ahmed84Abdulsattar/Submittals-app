import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { LogType, ProjectAdminRow } from '@innovo/contracts';
import { Button, Icon, ProjectCover, Skeleton } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatCount } from '@/shared/project';
import { toFocalPoint } from '../lib/photo';
import { projectsMessages as m } from '../messages';
import { LogFileCell, lastImport, projectHref, submittalsOf } from './project-cells';
import { ProjectRowMenu } from './project-row-menu';
import { ProjectStatusChip } from './project-status-chip';

const LOADING_CARDS = 6;
const PAGE_SIZE = 24;

/** 3 columns at 1440, 2 on tablets, 1 on phones (D47). */
const GRID = 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3';

type OnDelete = ((p: ProjectAdminRow) => void) | null;

/** One fact of the card: the label above, the value under it (values lead in weight, not in order: dt before dd). */
function Fact({ label, children, end }: { label: string; children: ReactNode; end?: boolean }) {
  return (
    <div className={end ? 'min-w-0 text-end' : 'min-w-0'}>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="mt-0.5 min-w-0">{children}</dd>
    </div>
  );
}

/** The project's photo across the top of the card (the banner rendition: a card is wider than the 320 px thumb). */
function Cover({ project }: { project: ProjectAdminRow }) {
  const image = project.image;
  return (
    <ProjectCover
      photoUrl={image?.url ?? null}
      {...(image ? { focal: toFocalPoint(image) } : {})}
      code={project.code}
    />
  );
}

/** The rows of the project held for review, as a line that stands out from the facts; nothing when there are none. */
function ReviewLine({ project }: { project: ProjectAdminRow }) {
  if (project.rowsToReview === 0) return null;
  return (
    <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
      <Icon name="alert" size={16} className="shrink-0 text-review" />
      {m.rowsToReview(project.rowsToReview)}
    </p>
  );
}

/** Code over the name; the name is the card's link, stretched over the whole card (the chip and menu sit above it). */
function CardTitle({ project }: { project: ProjectAdminRow }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-xs font-semibold tracking-[0.02em] text-fg-muted">{project.code}</p>
      <h2 className="text-title font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
        <Link
          href={projectHref(project.code)}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
        >
          {project.name}
        </Link>
      </h2>
    </div>
  );
}

interface CardProps {
  project: ProjectAdminRow;
  log: LogType;
  onDelete: OnDelete;
}

/** D47: one project as a large card: photo (ring tile without one), status, code, name, the log's file and count. */
function ProjectCard({ project, log, onDelete }: CardProps) {
  return (
    <li className="glass-card ui-lift relative flex min-w-0 flex-col overflow-hidden rounded-card text-fg">
      <Cover project={project} />
      <div className="absolute start-3 top-3 z-10">
        <ProjectStatusChip status={project.status} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-2">
          <CardTitle project={project} />
          {onDelete && (
            <div className="relative z-10 -me-2 -mt-1">
              <ProjectRowMenu project={project} onDelete={onDelete} />
            </div>
          )}
        </div>
        <ReviewLine project={project} />
        <dl className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 border-t border-line pt-3 text-sm">
          <Fact label={m.columns.file(logTypeLabel(log))}>
            <LogFileCell file={project.files[log]} />
          </Fact>
          <Fact label={m.columns.submittals} end>
            <span className="text-xl font-semibold tabular-nums">{formatCount(submittalsOf(project, log))}</span>
          </Fact>
          <Fact label={m.columns.lastImport}>{lastImport(project)}</Fact>
          <Fact label={m.columns.members} end>
            {project.memberCount}
          </Fact>
        </dl>
      </div>
    </li>
  );
}

interface Props {
  projects: readonly ProjectAdminRow[];
  /** The log whose file and submittals the cards show (D40). */
  log: LogType;
  /** Admins who may delete get the Open / Delete menu; null hides it. */
  onDelete?: OnDelete;
}

/** The place of the cards while the projects load. */
export function ProjectCardsSkeleton() {
  return (
    <div aria-busy="true" className={GRID}>
      {Array.from({ length: LOADING_CARDS }, (_, i) => (
        <Skeleton key={i} className="aspect-[4/3] w-full rounded-card" />
      ))}
    </div>
  );
}

/**
 * The Projects page list (D47): a grid of large cards at every width, one card per row on phones. It starts with 24
 * (eight rows of three); "Show more" adds as many and moves the keyboard to the first new card.
 */
export function ProjectCards({ projects, log, onDelete = null }: Props) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const list = useRef<HTMLUListElement>(null);
  const more = () => {
    flushSync(() => setLimit(limit + PAGE_SIZE));
    list.current?.children[limit]?.querySelector('a')?.focus();
  };
  return (
    <>
      <ul ref={list} aria-label={m.caption} className={GRID}>
        {projects.slice(0, limit).map((p) => (
          <ProjectCard key={p.id} project={p} log={log} onDelete={onDelete} />
        ))}
      </ul>
      {projects.length > limit && (
        <div className="flex flex-col items-center gap-2 pt-2">
          <p className="m-0 text-sm text-fg-muted">{m.showing(limit, projects.length)}</p>
          <Button variant="secondary" trailingIcon="chevron-down" onClick={more}>
            {m.more}
          </Button>
        </div>
      )}
    </>
  );
}
