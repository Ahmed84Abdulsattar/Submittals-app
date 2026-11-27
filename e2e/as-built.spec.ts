import { expect, expectRegisterTotal, expectTableLoaded, kpiTile, loginAs, logRadio, openRegisterOf, test, uploadLog } from './helpers';
import { AB_EXPECTED, AB_PROJECT_CODE, AB_PROJECT_NAME, abSyntheticFile, countOfPattern, percentPattern } from './workbooks';

/**
 * As Built (D41, ADR-0015): a third log with the Shop Drawing template on sheet "AB Log", its own register and KPIs,
 * never combined with Shop Drawings or Materials (D40). Expected numbers: docs/data/fixtures/ab-synthetic-expected.json.
 */
test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

const k = AB_EXPECTED.kpis;

test('an As Built upload is read as As Built and lands in the As Built register only', async ({ page }) => {
  await loginAs(page, 'admin');
  // The summary names the log read from the sheet ("AB Log") and the submittals it adds.
  const dialog = await uploadLog(page, abSyntheticFile(), { checkOnly: true });
  await expect(dialog.getByText('As Built', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByRole('button', { name: `Import ${AB_EXPECTED.rowsImported} submittals` })).toBeVisible();
  await dialog.getByRole('button', { name: `Import ${AB_EXPECTED.rowsImported} submittals` }).click();
  await expect(dialog.getByRole('region', { name: 'Import finished' })).toBeVisible({ timeout: 60_000 });

  // The register on As Built: latest revisions only (L), as in the file.
  await openRegisterOf(page, AB_PROJECT_NAME, 'AB');
  await expect(page).toHaveURL(/logType=AB/);
  await expectRegisterTotal(page, k.total);
  await expectTableLoaded(page);
  await expect(page.locator('tbody').getByRole('row').filter({ hasText: `${AB_PROJECT_CODE}-AB-` }).first()).toBeVisible();

  // The project has an As Built log only: no switch, the one log is stated as text (D40, D53).
  await expect(page.getByRole('group', { name: 'Log' })).toContainText('As Built');
  await expect(logRadio(page, 'Shop Drawings')).toHaveCount(0);
});

test('the project dashboard on As Built equals ab-synthetic-expected.json', async ({ page }) => {
  await loginAs(page, 'admin');
  await uploadLog(page, abSyntheticFile());
  await page.goto(`/projects/${AB_PROJECT_CODE}?logType=AB`);
  await expect(page.getByTestId('dashboard-log')).toHaveText('As Built', { timeout: 30_000 });
  await expect(kpiTile(page, 'total')).toContainText(String(k.total), { timeout: 30_000 });
  await expect(kpiTile(page, 'approved')).toContainText(percentPattern(k.approvalRate));
  await expect(kpiTile(page, 'approved')).toContainText(countOfPattern(k.approved, k.total));
  await expect(kpiTile(page, 'under-review')).toContainText(countOfPattern(k.underReview, k.total));
  await expect(kpiTile(page, 'revise-rejected')).toContainText(countOfPattern(k.reviseOrRejected, k.total));
  // Overdue base = submitted and not returned (rateBases.withConsultant); read from the file, not recalculated.
  await expect(kpiTile(page, 'overdue')).toContainText(countOfPattern(k.overdue, 3));
});
