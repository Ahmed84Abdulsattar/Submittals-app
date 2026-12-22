import { progressHref } from '@/shared/navigation';

/** The report of a closed month on the Progress page. */
export const reportHref = (projectId: string, month: string): string => progressHref(projectId, month);
