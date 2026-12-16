import { PROJECT_PARAM } from '@/shared/filters';

const query = (projectId: string, month: string) =>
  new URLSearchParams({ [PROJECT_PARAM]: projectId, month }).toString();

/** The Month-end page opened on one project and month. */
export const monthEndHref = (projectId: string, month: string): string => `/month-end?${query(projectId, month)}`;

/** The report of a closed month on the Progress page. */
export const reportHref = (projectId: string, month: string): string => `/progress?${query(projectId, month)}`;
