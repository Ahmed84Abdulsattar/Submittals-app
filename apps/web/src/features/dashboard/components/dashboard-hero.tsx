'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import type { LogType, ProjectImage, ProjectSummary } from '@innovo/contracts';
import { ProjectCarousel, ProjectHero, ProjectHeroSkeleton, type ProjectSlide } from '@innovo/ui';
import { useNavigate } from '@/shared/layout';
import { projectHref } from '@/shared/navigation';
import { dashboardMessages } from '../messages';

/** The banner rendition of a project's photo and where its subject sits (percent); no photo is the brand fallback. */
function photoOf(image: ProjectImage | null): Pick<ProjectSlide, 'photoUrl' | 'focal'> {
  if (!image) return { photoUrl: null };
  return { photoUrl: image.url, focal: { x: image.focalX * 100, y: image.focalY * 100 } };
}

/** A click the browser should handle itself: already taken over, another button, or a new tab / window. */
const leftToBrowser = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

interface PortfolioHeroProps {
  /** The projects the user can see; only the active ones get a slide. */
  projects: readonly ProjectSummary[];
  isLoading: boolean;
  /** The log in view: a slide opens the project's dashboard on the same log. */
  logType: LogType;
}

/**
 * The photo banner over the All projects dashboard: one slide per active project, each a link to that project's
 * dashboard. While the projects load its height is reserved, so the title block and figures below do not jump.
 */
export function PortfolioHero({ projects, isLoading, logType }: PortfolioHeroProps) {
  const navigate = useNavigate();
  if (isLoading) return <ProjectHeroSkeleton />;
  const slides: ProjectSlide[] = projects
    .filter((p) => p.status === 'ACTIVE')
    .map((p) => ({ id: p.id, code: p.code, name: p.name, href: projectHref(p.code, logType), ...photoOf(p.image) }));
  const open = (slide: ProjectSlide, event: MouseEvent<HTMLAnchorElement>) => {
    if (leftToBrowser(event)) return;
    event.preventDefault();
    void navigate(slide.href);
  };
  return (
    <ProjectCarousel
      slides={slides}
      label={dashboardMessages.hero.carousel}
      openLabel={dashboardMessages.hero.open}
      linkComponent={Link}
      onOpen={open}
    />
  );
}

/**
 * The photo banner over one project's dashboard: that project only, not a link. The picture alone: the title block
 * right under it is the one place for the code and the name.
 */
export function ProjectDashboardHero({ code, name, image }: { code: string; name: string; image: ProjectImage | null }) {
  return <ProjectHero code={code} name={name} caption={false} {...photoOf(image)} />;
}

export { ProjectHeroSkeleton as DashboardHeroSkeleton };
