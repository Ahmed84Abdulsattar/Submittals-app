'use client';

import type { LogType, UpdatePeriod } from '@innovo/contracts';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PROJECT_PARAM, buildReportParams, parseReportFilters, writeProjectChoice } from '@/shared/filters';
import { hrefOf, replaceUrl } from '@/shared/navigation';
import { FIRST_VIEW, type GroupView } from '../lib/group-view';
import { PERIOD_PARAM, periodIn, placeParams, tabIn, tabParams, viewsIn, withParams, type UpdatesTab } from '../lib/url-view';

type Scopes = Readonly<Record<UpdatesTab, string>>;
/** The place a tab was left at, kept while the other tab is open (the URL holds the place of the open tab only). */
type Left = Partial<Record<UpdatesTab, { scope: string; view: GroupView<string> }>>;

const START = placeParams(FIRST_VIEW);

/** The open tab and the place in each one. A tab opened again is where it was left, unless what it lists has changed. */
function useTabsView(params: URLSearchParams, scopes: Scopes, write: (next: URLSearchParams) => void) {
  const [left, setLeft] = useState<Left>({});
  const tab = tabIn(params);
  const views = viewsIn(params);
  const selectTab = (id: string) => {
    const next: UpdatesTab = id === 'fix' ? 'fix' : 'changed';
    if (next === tab) return;
    setLeft({ ...left, [tab]: { scope: scopes[tab], view: views[tab] } });
    const back = left[next]?.scope === scopes[next] ? left[next].view : FIRST_VIEW;
    write(withParams(params, { ...tabParams(next), ...placeParams(back) }));
  };
  return { tab, views, selectTab, setView: (view: GroupView<string>) => write(withParams(params, placeParams(view))) };
}

/** Project, log, period, tab, list, search and page, all in the URL. Another project, log or period starts on the first list. */
export function useUpdatesView(projectId: string | null) {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  const write = (next: URLSearchParams) => replaceUrl(hrefOf(pathname, next));
  const filters = parseReportFilters(params);
  const { logType } = filters;
  const time = periodIn(params, projectId !== null);
  // The mistakes are those of the whole log: the period does not move them.
  const scopes: Scopes = { changed: `${projectId}|${logType}|${time.period}`, fix: `${projectId}|${logType}` };
  const tabs = useTabsView(params, scopes, write);
  return {
    ...time,
    ...tabs,
    logType,
    selectProject: (id: string) => {
      if (id !== '') writeProjectChoice(id);
      write(withParams(params, { ...START, [PROJECT_PARAM]: id }));
    },
    setLogType: (next: LogType) => write(buildReportParams(withParams(params, START), { ...filters, logType: next })),
    setPeriod: (next: UpdatePeriod) => write(withParams(params, { ...(tabs.tab === 'changed' ? START : {}), [PERIOD_PARAM]: next })),
  };
}
