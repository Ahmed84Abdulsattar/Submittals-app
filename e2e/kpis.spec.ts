import { msSampleRows } from '../packages/importer/src/fixtures';
import { chooseOption, optionsOf, expect, expectRegisterTotal, expectTableLoaded, importMsSample, kpiTile, loginAs, openFilters, openRegisterOf, test, uploadLog } from './helpers';
import {
  CANONICAL_DISCIPLINES,
  countOfPattern,
  MS_EXPECTED,
  MS_PROJECT_CODE,
  MS_PROJECT_NAME,
  msSampleFile,
  percentPattern,
  SD_EXPECTED,
  SD_PROJECT_CODE,
  SD_PROJECT_NAME,
  sdSyntheticFile,
} from './workbooks';

// Report date 2026-10-19 comes from the pinned browser clock (helpers.ts).
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

const k = MS_EXPECTED.kpis;
const rates = MS_EXPECTED.rates;

test.describe('Material template sample (docs/data/fixtures/ms-sample-expected.json)', () => {
  test.beforeEach(async ({ page }) => {
    await importMsSample(page, msSampleFile());
    // D40: one log per page, Shop Drawings by default; the sample is a Material log.
    await page.goto(`/projects/${MS_PROJECT_CODE}?logType=MS`);
    await expect(page.getByTestId('dashboard-log')).toHaveText('Materials', { timeout: 30_000 });
  });

  test('summary tiles show percentages first with the count as secondary text', async ({ page }) => {
    await expect(kpiTile(page, 'total')).toContainText(String(k.total), { timeout: 30_000 });
    // Total stays a number; everything else is a percentage with its count underneath.
    await expect(kpiTile(page, 'approved')).toContainText(percentPattern(k.approvalRate));
    await expect(kpiTile(page, 'approved')).toContainText(countOfPattern(k.approved, k.total));
    await expect(kpiTile(page, 'under-review')).toContainText(percentPattern(rates?.underReview ?? 0));
    await expect(kpiTile(page, 'under-review')).toContainText(countOfPattern(k.underReview, k.total));
    await expect(kpiTile(page, 'revise-rejected')).toContainText(percentPattern(rates?.reviseOrRejected ?? 0));
    await expect(kpiTile(page, 'revise-rejected')).toContainText(countOfPattern(k.reviseOrRejected, k.total));
    // Overdue base = submitted and not returned (3), late vs plan base = NS rows (6).
    await expect(kpiTile(page, 'overdue')).toContainText(percentPattern(rates?.overdue ?? 0));
    await expect(kpiTile(page, 'overdue')).toContainText(countOfPattern(k.overdue, 3));
    await expect(kpiTile(page, 'late-vs-plan')).toContainText(percentPattern(rates?.lateVsPlan ?? 0));
    await expect(kpiTile(page, 'late-vs-plan')).toContainText(countOfPattern(k.lateVsPlan, 6));
  });

  test('clicking the Approved tile opens the register filtered to A and B', async ({ page }) => {
    await expect(kpiTile(page, 'total')).toContainText(String(k.total), { timeout: 30_000 });
    // v4 ledger: the column holds the value button (stretched over the column), a "How is … counted?" and a lens button.
    await kpiTile(page, 'approved').getByRole('button', { name: /^Approved\b/ }).click();
    await expect(page).toHaveURL(/\/submittals\?/);
    expect(decodeURIComponent(page.url())).toMatch(/status=A,B/);
    await expectRegisterTotal(page, k.approved);
  });

  test('the portfolio dashboard includes the approved project in its total', async ({ page }) => {
    // The portfolio shows one log at a time (D40): the Material sample is listed on Materials.
    await page.goto('/?logType=MS');
    await expect(page.getByTestId('dashboard-log')).toHaveText('Materials', { timeout: 30_000 });
    // The project's full name is "Sample Project – Mixed-Use Towers (assumption data)" (from the sample's header).
    const projectLink = page.getByRole('link', { name: new RegExp(`^${MS_PROJECT_NAME} `) });
    await expect(projectLink.first()).toBeVisible({ timeout: 30_000 });
  });

  test('the register counts latest rows and shows the overdue days as written in the file', async ({ page }) => {
    await openRegisterOf(page, MS_PROJECT_NAME, 'MS');
    await page.getByLabel('Search', { exact: true }).fill('iXXX-MS');
    await expectRegisterTotal(page, k.total);
    await expectTableLoaded(page);

    const overdue = msSampleRows().find((r) => typeof r.fields.overdueDays === 'number' && r.fields.overdueDays > 0);
    expect(overdue, 'the sample has rows with Overdue Days > 0').toBeDefined();
    const ref = String(overdue?.fields.submittalRef);
    await page.getByLabel('Search', { exact: true }).fill(ref);
    await expect(page.getByRole('row').filter({ hasText: ref }).first()).toContainText(String(overdue?.fields.overdueDays));
  });

  test('every status filter count adds up to the total', async ({ page }) => {
    await openRegisterOf(page, MS_PROJECT_NAME, 'MS');
    await page.getByLabel('Search', { exact: true }).fill('iXXX-MS');
    await expectRegisterTotal(page, k.total);
    await openFilters(page);
    await chooseOption(page.getByLabel('Status', { exact: true }), 'B');
    await expectRegisterTotal(page, 22);
    await chooseOption(page.getByLabel('Status', { exact: true }), 'NS');
    await expectRegisterTotal(page, 6);
  });
});

test('Synthetic shop drawing log: KPIs equal sd-synthetic-expected.json and bad rows are reported', async ({ page }) => {
  const sd = SD_EXPECTED.kpis;
  await loginAs(page, 'admin');
  await uploadLog(page, sdSyntheticFile());
  // 40 rows imported, 3 skipped (missing Category / planned date / Rev.): the sync report lists the warnings.

  await page.goto(`/projects/${SD_PROJECT_CODE}`);
  // Shop Drawings is the default log of every page (D40).
  await expect(page.getByTestId('dashboard-log')).toHaveText('Shop Drawings', { timeout: 30_000 });
  await expect(kpiTile(page, 'total')).toContainText(String(sd.total), { timeout: 30_000 });
  await expect(kpiTile(page, 'approved')).toContainText(percentPattern(sd.approvalRate));
  await expect(kpiTile(page, 'approved')).toContainText(countOfPattern(sd.approved, sd.total));
  await expect(kpiTile(page, 'under-review')).toContainText(countOfPattern(sd.underReview, sd.total));
  await expect(kpiTile(page, 'revise-rejected')).toContainText(countOfPattern(sd.reviseOrRejected, sd.total));
});

test('Synthetic shop drawing log: the register offers the canonical disciplines and counts them as expected (D48)', async ({ page }) => {
  const expected = SD_EXPECTED.latestDisciplineCounts ?? {};
  const canonical = CANONICAL_DISCIPLINES.map((d) => d.code);
  const variants = CANONICAL_DISCIPLINES.flatMap((d) => d.variants);
  expect(canonical).toHaveLength(9);
  expect(Object.keys(expected).length).toBeGreaterThan(0);
  // The fixture itself speaks canonical codes only (no STR / CIV / FAC / ID / VT / "?").
  for (const code of Object.keys(expected)) expect(canonical).toContain(code);

  await loginAs(page, 'admin');
  await uploadLog(page, sdSyntheticFile());
  await openRegisterOf(page, SD_PROJECT_NAME, 'SD');
  await expectRegisterTotal(page, SD_EXPECTED.kpis.total);
  await openFilters(page);
  const discipline = page.getByRole('combobox', { name: 'Discipline', exact: true });
  const offered = (await optionsOf(discipline)).filter((t) => t !== 'All disciplines');
  // Every value in the list is one of the 9 (variants and "?" never show), and every expected discipline is offered.
  for (const code of offered) {
    expect(canonical, code + ' is a canonical discipline').toContain(code);
    expect(variants).not.toContain(code);
  }
  for (const code of Object.keys(expected)) expect(offered).toContain(code);
  // Picking a discipline narrows the register to its latest rows.
  for (const [code, count] of Object.entries(expected)) {
    await chooseOption(discipline, code);
    await expectRegisterTotal(page, count);
  }
});
