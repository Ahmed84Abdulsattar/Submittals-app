import type { Locator, Page } from '@playwright/test';
import { ACCOUNT_MENU, expect, loginAs, openFilters, openMonths, openRow, openUploadPanel, projectIdOf, test } from '../helpers';
import { sdSyntheticFile } from '../workbooks';
import { scan, useTheme, VARIANTS, variantName, viewportOf } from './axe';

/**
 * axe (WCAG 2.1 A + AA) on the key dialogs, drawers, popovers and panels, light and dark, 1440 and 360 px. Each opener
 * returns the element to scan (a dialog is scanned on its own: the page behind it is inert); `undefined` scans the page.
 */
test.use({ reducedMotion: 'reduce' });

type Opener = (page: Page) => Promise<Locator | undefined>;

const dialog = async (page: Page, name?: string | RegExp): Promise<Locator> => {
  const found = name === undefined ? page.getByRole('dialog').last() : page.getByRole('dialog', { name });
  await expect(found).toBeVisible({ timeout: 30_000 });
  return found;
};

const OPENERS: Record<string, Opener> = {
  'register-drawer': async (page) => {
    await page.goto('/submittals');
    return openRow(page, /.+/);
  },
  'register-filters': async (page) => {
    await page.goto('/submittals', { waitUntil: 'networkidle' });
    await openFilters(page);
    return undefined;
  },
  'upload-panel': async (page) => {
    await page.goto('/import', { waitUntil: 'networkidle' });
    return openUploadPanel(page);
  },
  'upload-manifest': async (page) => {
    await page.goto('/import', { waitUntil: 'networkidle' });
    const panel = await openUploadPanel(page);
    await panel.locator('input[type="file"]').setInputFiles(sdSyntheticFile());
    await expect(panel.getByRole('button', { name: /^Import \d+ submittals?$/ })).toBeVisible({ timeout: 60_000 });
    return panel;
  },
  'command-palette': async (page) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const phoneButton = page.getByRole('button', { name: 'Search and jump' });
    if (await phoneButton.isVisible()) await phoneButton.click();
    else await page.keyboard.press('Control+k');
    const palette = await dialog(page, 'Command palette');
    await palette.getByRole('combobox').fill('Tower');
    await expect(palette.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
    return palette;
  },
  'kpi-help-popover': async (page) => {
    await page.goto('/projects/i128', { waitUntil: 'networkidle' });
    await page.getByTestId('kpi-approved').getByRole('button', { name: 'How is Approved counted?' }).click();
    return dialog(page, 'How is this counted?');
  },
  'progress-months-and-reclose': async (page) => {
    const id = await projectIdOf(page, 'Tower Residences');
    await page.goto(`/progress?project=${id}`, { waitUntil: 'networkidle' });
    await openMonths(page);
    await page.getByRole('button', { name: 'Re-close September 2026', exact: true }).click();
    return dialog(page);
  },
  'issue-new': async (page) => {
    await page.goto('/issues', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'New issue' }).click();
    return dialog(page);
  },
  'issue-drawer': async (page) => {
    await page.goto('/issues');
    return openRow(page, /.+/);
  },
  'lesson-new': async (page) => {
    await page.goto('/lessons', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'New lesson' }).click();
    return dialog(page);
  },
  'user-new': async (page) => {
    await page.goto('/users', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /new user|add user|create user/i }).first().click();
    return dialog(page);
  },
  'account-menu': async (page) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    // A disclosure (aria-expanded) with the account name and "Sign out", not an ARIA menu: the open page is scanned.
    const account = page.getByRole('button', { name: ACCOUNT_MENU });
    await account.click();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    return undefined;
  },
};

/** Phones only: the side panel becomes a drawer behind "Open menu". */
const PHONE_OPENERS: Record<string, Opener> = {
  'phone-menu-drawer': async (page) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open menu' }).click();
    return dialog(page);
  },
};

for (const variant of VARIANTS) {
  test.describe(variantName(variant), () => {
    test.use({ viewport: viewportOf(variant) });
    test.beforeEach(async ({ context, baseURL, page }) => {
      await useTheme(context, variant.theme, baseURL);
      await loginAs(page, 'admin');
    });

    const openers = variant.width === 360 ? { ...OPENERS, ...PHONE_OPENERS } : OPENERS;
    for (const [name, open] of Object.entries(openers)) {
      test(`dialog ${name}`, async ({ page }, info) => {
        const scope = await open(page);
        await scan(page, info, name, scope);
      });
    }
  });
}
