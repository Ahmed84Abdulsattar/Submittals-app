# ADR-0031: Exports are per project and by whole months
- Status: Accepted (18 Dec 2026)
- Date: 2026-12-18
- Deciders: product owner (decision, 18 Dec 2026); lead / architect; API engineer (contract)
- Changes: ADR-0029 §6 (the portfolio export no longer exists); D58 (the Register export on "All projects")

## Context
The Register and the Corrections page had two kinds of .xlsx export: one project (`GET /projects/{id}/exports/submittals`,
`/exports/corrections`) and every visible project at once (`GET /portfolio/exports/submittals`,
`/portfolio/exports/corrections`). The portfolio export is the heaviest request of the app: SheetJS builds the whole
workbook in memory, two at once on 40 projects reached 2.5 GB (R-PERF6), and it needed its own gate
(`PORTFOLIO_EXPORT_MAX_CONCURRENT` = 1, 503 `SERVICE_BUSY`). At 100 projects it grows further. The period of an export was
any day range (`from` / `to`), which the users do not need: they report by month.

## Decision
1. **Every export is ONE project.** `GET /portfolio/exports/submittals` and `GET /portfolio/exports/corrections` are
   removed (404). The web app offers the export only when one project is chosen. The portfolio *lists* stay.
2. **The period is whole months.** The two project exports take `fromMonth` / `toMonth` (`YYYY-MM`), both or none:
   - none: the whole project;
   - `fromMonth` = `toMonth`: one month;
   - otherwise months `fromMonth` to `toMonth` inclusive.
   One month alone, `toMonth` before `fromMonth` or a bad month is 400 `VALIDATION_FAILED`. The day parameters `from` /
   `to` are refused on the exports (400); the register list keeps them.
3. **The server turns the months into days**: the first day of `fromMonth` and the last day of `toMonth`
   (`endOfMonth` of `packages/domain`). It applies them with the register's existing date rule: Date Submitted, or Planned
   Submission Date for NS rows. The other filters and the sort are the list's. Corrections have no row date; their period
   is the month the correction was made (`createdAt`) in the business time zone (`BUSINESS_TIME_ZONE`, as every business
   day and month of the app).
4. **The file name says what is in it**, sent in `Content-Disposition` and built by one helper in `packages/contracts`
   (the web uses the same one):
   - register: `<code>-<log>-<period>.xlsx`, e.g. `i128-SD-2026-01_to_2026-03.xlsx`, `i128-SD-2026-02.xlsx`,
     `i128-SD-all.xlsx`;
   - corrections: `<code>[-<log>]-corrections-<period>.xlsx`.

## Why
- **Memory** (product owner, 18 Dec 2026). One project's export is bounded by one project's rows, not by the portfolio.
  The largest export of the app no longer exists, and neither does its out-of-memory risk.
- Reports are monthly (month-end close, ADR-0010). Whole months match how the figures are read and named; a file named
  after its project, log and months can be filed as is.

## Consequences
- Contracts: `SubmittalExportQuerySchema`, `CorrectionExportQuerySchema`, `exportPeriodFields` / `checkExportPeriod`,
  `submittalExportFileName`, `correctionExportFileName` (`packages/contracts/src/export-period.ts`).
  `PortfolioCorrectionFiltersSchema` is removed. Web client: `exportPortfolioSubmittals` and `exportPortfolioCorrections`
  are removed; `exportSubmittals(projectId, SubmittalExportQuery)` and `exportCorrections(projectId, CorrectionExportQuery)`.
- API: `ExportPortfolioRegister`, `portfolioRegisterSheets` and the portfolio branch of `ExportCorrections` are removed.
  The equivalence suite (ADR-0029) proves the export per project.
- **The export gate stays, on the two project exports** (decided by the lead, 18 Dec 2026). A styled workbook is built
  whole in memory and the server may be small. `@ExcelExportRoute()` (`common/http/heavy-route.ts`) takes only the export
  gate, not the portfolio gate, because one project is not a portfolio read. `PORTFOLIO_EXPORT_MAX_CONCURRENT` (default 1)
  now means "concurrent Excel exports"; 2 more wait up to `PORTFOLIO_QUEUE_WAIT_MS`, then 503 `SERVICE_BUSY` +
  `Retry-After`. The name is kept so existing `.env` files keep working.
- **The styled workbook writer** (`writeWorkbook`, exceljs, in `packages/importer`) runs on the server only. The web imports
  `@innovo/importer` only in its contract tests (`shared/api/contract`: templates, fixtures and the plain SheetJS
  `writePlainWorkbook` that builds the input files), never in app code.
- Breaking for clients of the removed routes. The only client is the web app, changed in the same release, so there is
  no `/v2`.
