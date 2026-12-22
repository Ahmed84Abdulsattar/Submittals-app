'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { Icon } from '@innovo/ui';
import { writeProjectChoice } from '../filters/project-choice-store';
import { linkedPageOf, namedProjects, projectNamed, resolveLink, type LinkedPage } from '../filters/project-link';
import { logTypeFromParams } from '../filters/report-filters';
import { hrefOf, projectHref, replaceUrl } from '../navigation';
import { useProjects } from '../project/use-projects';
import { linkMessages as text } from './messages';

const valueOf = (params: URLSearchParams): string => namedProjects(params).join(',');

interface Notice {
  pathname: string;
  /** The project values of the URL the notice belongs to: the link as opened, and what it became. */
  opened: string;
  became: string;
  /** What is shown instead; null when the page now asks for a project. */
  shown: string | null;
}

const shownOf = (page: LinkedPage, shown: readonly ProjectSummary[]): string | null =>
  shown.length > 0 ? shown.map((p) => p.name).join(', ') : page.without === 'one' ? null : text.without[page.without];

/**
 * The URL to show instead of the one in view, or null. The dashboard `/` is All projects only: a link that names a project
 * there opens that project's dashboard `/projects/<code>` on the same log (ADR-0026).
 */
function targetOf(pathname: string, params: URLSearchParams, projects: readonly ProjectSummary[]): string | null {
  const link = resolveLink(params, projects);
  const now = link?.params ?? params;
  const first = projectNamed(projects, namedProjects(now)[0] ?? '');
  if (pathname === '/' && first !== undefined) return projectHref(first.code, logTypeFromParams(now));
  return link === null ? null : hrefOf(pathname, link.params);
}

/** What the URL in view needs: nothing (the usual case, decided from the list the app has loaded), or another URL. */
function useLink(pathname: string, search: string) {
  const list = useProjects();
  const page = linkedPageOf(pathname);
  if (page === null) return { page, value: '', link: null, target: null, known: null };
  const params = new URLSearchParams(search);
  const value = valueOf(params);
  const projects = list.data?.items ?? [];
  if (value === '' || projects.length === 0) return { page, value, link: null, target: null, known: null };
  const resolved = resolveLink(params, projects);
  // A project created a moment ago may be missing from a list that is being read again: wait for the answer.
  const link = resolved?.missing && list.isFetching ? null : resolved;
  const target = resolved?.missing && list.isFetching ? null : targetOf(pathname, params, projects);
  const known = resolved === null && !value.includes(',') ? value : null;
  return { page, value, link, target, known };
}

/**
 * Looks after the project named in a shared link, for every page: a project code becomes the project's id in the URL,
 * and a project the user cannot see is said so instead of silently showing another one. The notice does not tell
 * whether the project exists, and goes with the next choice or page.
 */
export function ProjectLinkNotice() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { page, value, link, target, known } = useLink(pathname, search);
  const [notice, setNotice] = useState<Notice | null>(null);

  const current = notice?.pathname === pathname && (value === notice.opened || value === notice.became) ? notice : null;
  if (page !== null && link?.missing && current?.opened !== value) {
    setNotice({ pathname, opened: value, became: valueOf(link.params), shown: shownOf(page, link.shown) });
  } else if (notice !== null && current === null) setNotice(null);

  useEffect(() => {
    if (target !== null) replaceUrl(target);
  }, [target]);
  // The project in view is remembered for the tab, but only one that exists.
  useEffect(() => {
    if (known !== null) writeProjectChoice(known);
  }, [known]);

  return (
    <div role="status">
      {current !== null && (
        <p className="mb-4 flex items-start gap-2 rounded-card border border-line bg-surface p-3 text-sm">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
          <span>{current.shown === null ? text.missingChoose : text.missing(current.shown)}</span>
        </p>
      )}
    </div>
  );
}
