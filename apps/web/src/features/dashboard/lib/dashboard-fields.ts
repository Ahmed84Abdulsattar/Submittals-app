import type { FilterField } from '@/shared/filters';

/** The dashboards' own filters: the project and the log are chosen in the scope bar (ADR-0026). */
export const DASHBOARD_FIELDS: readonly FilterField[] = ['discipline', 'group', 'category', 'subcontractor', 'location2', 'dateRange'];
