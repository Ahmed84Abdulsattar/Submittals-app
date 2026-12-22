'use client';

import { useQuery } from '@tanstack/react-query';
import { appConfigQuery, useApiClient } from '../api';

/** The app configuration (GET /app-config): the business time zone, corrections switch, e-mail domain, SharePoint. */
export function useAppConfig(enabled = true) {
  const client = useApiClient();
  return useQuery({ ...appConfigQuery(client), enabled });
}
