'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { PROJECT_PARAM } from '@/shared/filters';
import { hrefOf, replaceUrl } from '@/shared/navigation';

export interface ProfileFocus {
  /** The project the page looks at (`?project=`), null for all their projects. */
  focus: string | null;
  setFocus: (projectId: string | null) => void;
}

/** The project a subcontractor's page focuses on, kept in the URL so the view can be shared. */
export function useProfileFocus(): ProfileFocus {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const focus = new URLSearchParams(search).get(PROJECT_PARAM);
  const setFocus = useCallback(
    (projectId: string | null) => {
      const next = new URLSearchParams(search);
      if (projectId === null) next.delete(PROJECT_PARAM);
      else next.set(PROJECT_PARAM, projectId);
      replaceUrl(hrefOf(pathname, next));
    },
    [pathname, search],
  );
  return { focus: focus === '' ? null : focus, setFocus };
}
