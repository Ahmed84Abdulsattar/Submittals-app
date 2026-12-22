'use client';

import type { LogType, PortfolioSubmittalQuery } from '@innovo/contracts';
import { useEffect, useState } from 'react';
import { useSubmittalSearch } from '@/shared/search';

const DELAY_MS = 300;
const RESULTS = 8;

/** Finds submittals of one project's log by reference or title, 300 ms after the typing stops. */
export function useProjectSubmittalSearch(projectId: string, logType: LogType, text: string) {
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const enabled = projectId !== '' && q !== '' && text.trim() !== '';
  const query: PortfolioSubmittalQuery = { logType, projectIds: [projectId], q, pageSize: RESULTS };
  const found = useSubmittalSearch([query], enabled);
  return { enabled, isPending: found.isPending, isError: found.isError, data: { items: found.items } };
}
