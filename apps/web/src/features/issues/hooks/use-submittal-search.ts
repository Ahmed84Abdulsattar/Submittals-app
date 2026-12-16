'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { LogType, PortfolioSubmittalQuery } from '@innovo/contracts';
import { useEffect, useState } from 'react';
import { queryKeys, useApiClient } from '@/shared/api';

const DELAY_MS = 300;
const RESULTS = 8;

/** Finds submittals of one project's log by reference or title, 300 ms after the typing stops. */
export function useSubmittalSearch(projectId: string, logType: LogType, text: string) {
  const client = useApiClient();
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const enabled = projectId !== '' && q !== '' && text.trim() !== '';
  const query: PortfolioSubmittalQuery = { logType, projectIds: [projectId], q, pageSize: RESULTS };
  const found = useQuery({
    queryKey: queryKeys.portfolioSubmittals(query),
    queryFn: () => client.listPortfolioSubmittals(query),
    enabled,
    placeholderData: keepPreviousData,
  });
  return { ...found, enabled };
}
