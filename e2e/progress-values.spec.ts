import { msSampleRows } from '../packages/importer/src/fixtures';
import { expect, expectRegisterTotal, expectTableLoaded, importMsSample, projectIdOf, test } from './helpers';
import { MS_EXPECTED, MS_PROJECT_CODE, MS_PROJECT_NAME, msSampleFile, ratePattern, serialToIso } from './workbooks';

// Report date 2026-10-19 comes from the pinned browser clock (helpers.ts).
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1600 } });

const monthLabel = (month: string): string =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

test.describe('Material sample, report date 2026-10-19', () => {
  test.beforeEach(async ({ page }) => {
    await importMsSample(page, msSampleFile());
  });

  test('the 12-month progress table equals monthlyProgress of ms-sample-expected.json', async ({ page }) => {
    const id = await projectIdOf(page, MS_PROJECT_NAME);
    await page.goto(`/progress?project=${id}&logType=MS`);
    const table = page.getByRole('table', { name: 'Monthly progress, last 12 months' });
    await expect(table).toBeVisible({ timeout: 30_000 });
    const months = MS_EXPECTED.monthlyProgress ?? [];
    expect(months).toHaveLength(12);
    for (const m of months) {
      const cells = table.getByRole('row').filter({ hasText: monthLabel(m.month) }).first().getByRole('cell');
      await expect(cells.nth(1), `${m.month} submitted`).toHaveText(String(m.submitted));
      await expect(cells.nth(2), `${m.month} approved`).toHaveText(String(m.approved));
      await expect(cells.nth(5), `${m.month} cumulative approval`).toHaveText(ratePattern(m.cumulativeApprovalRate));
    }
  });

  test('the date range filters on Date Submitted, and Not Submitted rows on Planned Submission Date (D5)', async ({ page }) => {
    // Latest revision per reference, dated by Date Submitted, or by Planned Submission Date when nothing was submitted.
    const latest = new Map<string, { rev: number; date: string }>();
    for (const { fields } of msSampleRows()) {
      const ref = String(fields.submittalRef);
      const rev = Number(fields.rev);
      const serial = typeof fields.dateSubmitted === 'number' ? fields.dateSubmitted : fields.plannedSubmissionDate;
      if (typeof serial !== 'number') continue;
      const known = latest.get(ref);
      if (known === undefined || rev > known.rev) latest.set(ref, { rev, date: serialToIso(serial) });
    }
    const from = '2026-09-01';
    const to = '2026-09-30';
    const expected = [...latest.values()].filter((r) => r.date >= from && r.date <= to).length;
    expect(expected).toBeGreaterThan(0);

    const id = await projectIdOf(page, MS_PROJECT_NAME);
    await page.goto(`/submittals?project=${id}&logType=MS&from=${from}&to=${to}`);
    await expectRegisterTotal(page, expected);
    await expectTableLoaded(page);
    // An empty range returns nothing.
    await page.goto(`/submittals?project=${id}&logType=MS&from=2030-01-01&to=2030-01-31`);
    await expectRegisterTotal(page, 0);
  });

  test('the Overdue tile uses the rows with the consultant as its base', async ({ page }) => {
    await page.goto(`/projects/${MS_PROJECT_CODE}?logType=MS`);
    const overdue = page.getByTestId('kpi-overdue');
    // 2 overdue of the 3 rows submitted and not returned: 66.7 %, not 2 of 40.
    await expect(overdue).toContainText('66.7', { timeout: 30_000 });
    await expect(overdue).toContainText(/2\s+of\s+3/);
  });
});
