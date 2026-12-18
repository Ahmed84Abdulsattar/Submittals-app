import { PROJECT_PARAM } from '@/shared/filters';

/** The report of a closed month on the Progress page. */
export const reportHref = (projectId: string, month: string): string =>
  `/progress?${new URLSearchParams({ [PROJECT_PARAM]: projectId, month }).toString()}`;
