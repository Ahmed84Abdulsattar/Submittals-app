/**
 * Public API of `reporting`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * - `GetProjectKpis` / `GetPortfolioKpis`: docs/02 §3 `getKpis(scope, filters, asOf)` (asOf = the server clock).
 * - Events: `MonthClosed`.
 * - `ReportingProjectPurge`: the month-end snapshots part of the admin project delete (`project-admin`).
 */
export { ReportingModule } from './reporting.module';
export { MonthClosed, type MonthClosedPayload } from './application/events';
export { GetPortfolioKpis, GetProjectKpis } from './application/get-kpis';
export { ReportingProjectPurge } from './application/project-purge';
