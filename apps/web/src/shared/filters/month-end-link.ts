import { PROJECT_PARAM } from './project-choice-store';

/** The Month-end page opened on one project and month: where that month is closed. */
export const monthEndHref = (projectId: string, month: string): string =>
  `/month-end?${new URLSearchParams({ [PROJECT_PARAM]: projectId, month }).toString()}`;
