import { PackageBreakdownSchema } from '../package-kpis';
import { LogTypeQuerySchema } from '../snapshot';
import type { Endpoint } from './types';

export const PACKAGES_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/projects/{projectId}/packages',
    tag: 'Packages',
    summary: 'KPIs per package (Location 1) of one log type; they add up to the project KPIs (ADR-0023)',
    access: 'kpis:read',
    query: LogTypeQuerySchema,
    response: PackageBreakdownSchema,
  },
];
