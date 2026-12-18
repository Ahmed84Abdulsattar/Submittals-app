# ADR-0006: One API contract test suite for the mock and the live API
- Status: Accepted (amended 2026-10-20: acceptance fixture, see "Amendments"; the live API is the only target since ADR-0028)
- Date: 2026-10-15
- Deciders: Architect, API engineer

## Context
ADR-0003 promises that switching from the mock API to the NestJS API is "one setting". That promise needs a test:
the same behavioural checks (every endpoint, import of the anonymised fixture → 1,695 / 1,614 / 31 / 50 [superseded 2026-10-20, amendment A1], edits, revisions)
must run against the mock now and against the backend from phase B1. A `*.test.ts` file cannot be reused: Vitest runs it
on its own, bound to one target.

## Options considered
1. **Duplicate the tests** in the web app (mock) and in `apps/api` (Supertest). Drift is guaranteed.
2. **Suite as plain functions** (`describeApiContract(name, target)`) in `apps/web/src/shared/api/contract/`, called from thin
   `*.test.ts` entry files per target (mock now; live with a base URL later). Lives next to `HttpApiClient`, which it drives.
3. Separate workspace package for the suite. Cleaner isolation, but one more package for a few files; can be extracted later.

## Decision
Option 2.
- `apps/web/src/shared/api/contract/**` is test code that is not named `*.test.ts`. ESLint exempts it from
  `max-lines-per-function` only (same override as other test files, `packages/config/eslint/index.mjs`); `max-lines` still applies.
- dependency-cruiser rule `contract-suite-only-from-tests`: only test files (and the suite itself) may import it, so it never
  reaches a production bundle.
- The suite talks only through `HttpApiClient` and the contracts; it never reaches into `src/mocks`.

## Consequences
+ The B1 backend is accepted when the same suite passes against it.
- The suite is stateful and ordered (reset → import → read → edit → reset), so it needs a dedicated target (fresh mock, or a test database).
- If the backend team needs it outside `apps/web`, move the folder into a package; no other change.

## Amendments
**A1 (2026-10-20) — acceptance fixture.** The i128 September numbers are obsolete (docs/05 §1). The suite imports the unified
Material template sample instead and expects the values in `docs/data/fixtures/ms-sample-expected.json` (report date
2026-10-19, review days 14/14), plus the synthetic Shop Drawing fixture and its documented numbers from the data engineer. The
report date is injected, never taken from the clock. Edit and revision checks run only with `ALLOW_LOG_EDITS=true`; the suite
also checks that log-field edits are refused when it is `false`.

**A2 (2026-10-20) — corrections instead of edits (ADR-0012).** The edit and revision checks are replaced by correction checks:
a Technical Manager correction (reason required) changes the effective value and the KPIs; a re-upload of the same file keeps it;
a changed Excel value raises a conflict; a non-TM user gets 403; with `ALLOW_LOG_EDITS=false` every correction write gets 403
`LOG_EDITS_DISABLED`. Creating rows or revisions is not an endpoint any more.
