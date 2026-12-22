/**
 * Public API of `reporting`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * - `GetProjectKpis` / `GetPortfolioKpis`: docs/02 §3 `getKpis(scope, filters, asOf)` (asOf = the server clock).
 * - `ReportingProjectPurge`: the month-end snapshots part of the admin project delete (`project-admin`).
 */
export { ReportingModule } from './reporting.module';
export { GetPortfolioKpis, GetProjectKpis } from './application/get-kpis';
export { ReportingProjectPurge } from './application/project-purge';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { REPORTING_PROBLEMS } from './http/reporting-problems';
