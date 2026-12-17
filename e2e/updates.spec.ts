import type { Page } from '@playwright/test';
import { expect, loginAs, selectProject, test, uploadLog } from './helpers';
import { LONG_REF_CODE, longRef, longRefSdFile } from './workbooks';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

test('without a project the page counts per project, and a line opens the rows it counts', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/updates');
  const lines = page.getByRole('table', { name: /^What changed per project/ }).getByRole('row');
  await expect(lines.nth(1)).toBeVisible({ timeout: 30_000 });
  const listed = await lines.nth(1).locator('[data-figure]').first().getAttribute('data-figure');
  await lines.nth(1).getByRole('link').click();
  await expect(page).toHaveURL(/\/updates\?.*project=.*period=WEEK/);
  await expect(page.getByRole('tab', { name: /^What changed/ })).toContainText(listed ?? 'no figure');
});

test('updates list what the files changed and open a submittal in the register', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/updates?project=i128');
  await expect(page.getByRole('heading', { level: 1, name: 'Updates' })).toBeVisible();
  await expect(page.getByText(/^Latest file with a change: /)).toBeVisible({ timeout: 30_000 });
  const first = page.getByRole('table').first();
  await expect(first).toBeVisible();
  await first.getByText(/Rev \d/).first().click();
  await expect(page).toHaveURL(/\/submittals\?.*open=/);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the mistakes of a log say what to do in the Excel, on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'viewer');
  await page.goto('/updates?project=i128');
  await page.getByRole('tab', { name: /^To fix in the Excel/ }).click();
  await expect(page.getByText(/something to put right|No mistakes found/)).toBeVisible({ timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

const ROWS = 60;

/** The text of a reference stays inside its own cell, at every width. */
async function expectRefInsideCell(page: Page, ref: string): Promise<void> {
  const text = page.getByText(ref, { exact: true });
  await expect(text).toBeVisible();
  const spill = await text.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().right - (el.closest('td')?.getBoundingClientRect().right ?? 0);
  });
  expect(spill).toBeLessThanOrEqual(0);
}

test('every counted row can be reached and searched, and a 50-character reference stays in its column', async ({ page }) => {
  await loginAs(page, 'admin');
  await uploadLog(page, longRefSdFile(ROWS));
  await page.goto('/updates');
  await selectProject(page, LONG_REF_CODE);
  await expect(page.getByRole('tab', { name: /^What changed/ })).toContainText(String(ROWS), { timeout: 30_000 });
  const kind = page.getByRole('button', { name: `New in the log ${ROWS}` });
  await kind.click();
  await expect(kind).toHaveAttribute('aria-pressed', 'true');
  await expectRefInsideCell(page, longRef(1));
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(`Showing 51 to ${ROWS} of ${ROWS}`)).toBeVisible();
  await expectRefInsideCell(page, longRef(ROWS));

  await page.getByRole('searchbox', { name: 'Search this list' }).fill(longRef(37).toLowerCase());
  await expect(page.getByText(`1 of ${ROWS} match`)).toBeVisible();
  await expectRefInsideCell(page, longRef(37));

  await page.getByRole('tab', { name: /^To fix in the Excel/ }).click();
  await page.getByRole('button', { name: `Answered, but no Date Returned ${ROWS}` }).click();
  await expectRefInsideCell(page, longRef(1));

  await page.setViewportSize({ width: 360, height: 800 });
  await expectRefInsideCell(page, longRef(1));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
