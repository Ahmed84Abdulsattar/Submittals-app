'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { hasLocations } from '@innovo/domain';
import { Icon } from '@innovo/ui';
import { useQuery } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '../api';
import { readStoredProject, writeProjectChoice } from '../filters/project-choice-store';
import { linkedPageOf, namedProjects, resolveLink, type LinkedPage, type ResolvedLink } from '../filters/project-link';
import { hrefOf, replaceUrl } from '../navigation';
import { linkMessages as text } from './messages';

/** The project a page for one project opens on: the one used last in this tab, else the first the page can show. */
function fallbackOf(projects: readonly ProjectSummary[], pathname: string): ProjectSummary | undefined {
  const stored = readStoredProject();
  const shows = (p: ProjectSummary) => pathname !== '/packages' || p.logTypes.some((logType) => hasLocations(logType));
  return projects.find((p) => p.id === stored) ?? projects.find(shows) ?? projects[0];
}

const valueOf = (page: LinkedPage, params: URLSearchParams): string => namedProjects(page, params).join(',');

interface Notice {
  pathname: string;
  /** The project values of the URL the notice belongs to: the link as opened, and what it became. */
  opened: string;
  became: string;
  shown: string;
}

const noticeOf = (pathname: string, page: LinkedPage, opened: string, link: ResolvedLink): Notice => ({
  pathname,
  opened,
  became: valueOf(page, link.params),
  shown: link.shown.map((p) => p.name).join(', ') || text.without[page.without],
});

/** What the URL in view needs: nothing (the usual case, decided from the list the app has loaded), or another URL. */
function useLink(pathname: string, search: string) {
  const client = useApiClient();
  const list = useQuery({ queryKey: queryKeys.projects(), queryFn: () => client.listProjects() });
  const page = linkedPageOf(pathname);
  if (page === null) return { page, value: '', link: null, known: null };
  const params = new URLSearchParams(search);
  const value = valueOf(page, params);
  const projects = list.data?.items ?? [];
  if (value === '' || projects.length === 0) return { page, value, link: null, known: null };
  const link = resolveLink(page, params, projects, fallbackOf(projects, pathname));
  const known = link === null && page.param === 'project' ? value : null;
  // A project created a moment ago may be missing from a list that is being read again: wait for the answer.
  return { page, value, link: link?.missing && list.isFetching ? null : link, known };
}

/**
 * Looks after the project named in a shared link, for every page: a project code becomes the project's id in the URL,
 * and a project the user cannot see is said so instead of silently showing another one. The notice does not tell
 * whether the project exists, and goes with the next choice or page.
 */
export function ProjectLinkNotice() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { page, value, link, known } = useLink(pathname, search);
  const [notice, setNotice] = useState<Notice | null>(null);

  const current = notice?.pathname === pathname && (value === notice.opened || value === notice.became) ? notice : null;
  if (page !== null && link?.missing && current?.opened !== value) setNotice(noticeOf(pathname, page, value, link));
  else if (notice !== null && current === null) setNotice(null);

  const href = link === null ? null : hrefOf(pathname, link.params);
  useEffect(() => {
    if (href !== null) replaceUrl(href);
  }, [href]);
  // The project in view is remembered for the tab, but only one that exists.
  useEffect(() => {
    if (known !== null) writeProjectChoice(known);
  }, [known]);

  return (
    <div role="status">
      {current !== null && (
        <p className="mb-4 flex items-start gap-2 rounded-card border border-line bg-surface p-3 text-sm">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
          <span>{text.missing(current.shown)}</span>
        </p>
      )}
    </div>
  );
}
