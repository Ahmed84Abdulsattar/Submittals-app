'use client';

import type { CorrectionStatus } from '@innovo/contracts';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { PROJECT_PARAM, writeProjectChoice } from '@/shared/filters';
import { hrefOf, replaceUrl } from '@/shared/navigation';

/** The three lists of the Corrections page and the states each one holds. */
export const CORRECTION_TABS = ['conflicts', 'inForce', 'history'] as const;
export type CorrectionTab = (typeof CORRECTION_TABS)[number];

export const TAB_STATUS: Readonly<Record<CorrectionTab, CorrectionStatus[]>> = {
  conflicts: ['CONFLICT'],
  inForce: ['ACTIVE'],
  history: ['RESOLVED', 'WITHDRAWN'],
};

const TAB_PARAM = 'tab';

const isTab = (value: string | null): value is CorrectionTab => (CORRECTION_TABS as readonly (string | null)[]).includes(value);

export interface CorrectionsView {
  /** `?project=` as written; null is All projects. */
  projectId: string | null;
  /** `?tab=`; null when the link names none (the page then picks by what the caller may do). */
  tab: CorrectionTab | null;
  page: number;
  selectProject: (projectId: string) => void;
  selectTab: (tab: string) => void;
  setPage: (page: number) => void;
}

/** Project and tab are in the URL, so a list can be shared; the page starts again with every change of them. */
export function useCorrectionsView(): CorrectionsView {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const params = new URLSearchParams(search);
  const [paged, setPaged] = useState({ search, page: 1 });
  const write = (key: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value === '') next.delete(key);
    else next.set(key, value);
    replaceUrl(hrefOf(pathname, next));
  };
  const tab = params.get(TAB_PARAM);
  return {
    projectId: params.get(PROJECT_PARAM) || null,
    tab: isTab(tab) ? tab : null,
    page: paged.search === search ? paged.page : 1,
    selectProject: (id) => {
      if (id !== '') writeProjectChoice(id);
      write(PROJECT_PARAM, id);
    },
    selectTab: (id) => write(TAB_PARAM, id),
    setPage: (page) => setPaged({ search, page }),
  };
}
