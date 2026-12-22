'use client';

import { Icon, Kbd } from '@innovo/ui';
import { usePathname, useSearchParams } from 'next/navigation';
import { LogSwitch } from '../filters/log-switch';
import { writeProjectChoice } from '../filters/project-choice-store';
import { ProjectSelect } from '../filters/project-select';
import { DEFAULT_LOG_TYPE } from '../filters/report-filters';
import { useCompactFilters } from '../filters/use-compact';
import { useProjectLogTypes } from '../filters/use-project-log-types';
import { useProjectOptions } from '../filters/use-project-options';
import { projectCodeOf, pushUrl, replaceUrl } from '../navigation';
import { useCommandCenter } from './commands/command-center';
import { scopeMessages as text } from './messages';
import { NO_SCOPE, isScopedPage, scopeChangeHref, scopeOfPage, type ScopeChange } from './nav-scope';
import { useNavigate } from './route-transition';

const pathOf = (href: string): string => href.split('?')[0] ?? href;

/**
 * Where a choice goes: in place (replace), to another project's dashboard (a new history entry written in the browser,
 * D55), or to another route (`/` and a project dashboard are two routes: the router renders the other page, with the
 * page change every other link runs).
 */
function useGo(pathname: string): (href: string) => void {
  const navigate = useNavigate();
  return (href: string) => {
    const path = pathOf(href);
    if (path === pathname) replaceUrl(href);
    else if (projectCodeOf(path) !== null && projectCodeOf(pathname) !== null) pushUrl(href);
    else void navigate(href);
  };
}

/** Opens the command palette; the shortcut is shown beside it. Phones have the top bar's search button instead. */
function SearchButton() {
  const { openPalette } = useCommandCenter();
  return (
    <button
      type="button"
      onClick={openPalette}
      className="ui-focus ms-auto hidden min-h-10 items-center gap-2 rounded-md px-3 text-sm text-fg-muted hover:bg-hover hover:text-fg lg:inline-flex"
    >
      <Icon name="search" size={16} />
      {text.search}
      <Kbd shortcut="mod+k" />
    </button>
  );
}

function ScopeControls({ pathname }: { pathname: string }) {
  const search = useSearchParams().toString();
  const compact = useCompactFilters();
  const list = useProjectOptions(false);
  const scope = scopeOfPage(pathname, new URLSearchParams(search), NO_SCOPE, list.projects);
  const logType = scope.logType ?? DEFAULT_LOG_TYPE;
  const go = useGo(pathname);
  const change = (next: ScopeChange) => go(scopeChangeHref(pathname, search, next, list.projects));
  // A project without the log in view opens on one of its own logs (D45): in place, like a choice.
  const logTypes = useProjectLogTypes(scope.projectId, logType, (next) =>
    replaceUrl(scopeChangeHref(pathname, search, { logType: next }, list.projects, { keepPageState: true })),
  );
  const pick = (projectId: string) => {
    if (projectId !== '') writeProjectChoice(projectId);
    change({ projectId });
  };
  return (
    <>
      <ProjectSelect
        hideLabel
        value={scope.projectId ?? ''}
        options={list.options}
        isLoading={list.isLoading}
        allLabel={text.allProjects}
        onChange={pick}
      />
      <LogSwitch hideLabel value={logType} options={logTypes} compact={compact} onChange={(next) => change({ logType: next })} />
      <SearchButton />
    </>
  );
}

/**
 * The scope bar (ADR-0026): the one place the project and the log are chosen, at the top of the content column of the
 * dashboards and the report pages; pages never render their own. Sticky from 1024 px; on phones it is the row under
 * the top bar and scrolls away with the page (two stuck bars would take a third of a 360 px screen).
 */
export function ScopeBar() {
  const pathname = usePathname();
  if (!isScopedPage(pathname)) return null;
  return (
    <section
      aria-label={text.label}
      data-testid="scope-bar"
      className="z-20 border-b border-line bg-card lg:sticky lg:top-0"
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-1.5 sm:px-6">
        <ScopeControls pathname={pathname} />
      </div>
    </section>
  );
}
