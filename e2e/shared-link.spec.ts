import type { Page } from '@playwright/test';
import { expect, loginAs, projectIdOf, projectPicker, test } from './helpers';

/** A link names a project by id or code; one the user cannot see is said so, never silently another project. */
const NOTICE = /^This link is for a project you do not have access to, or that no longer exists\. Showing (.+) instead\.$/;
const notice = (page: Page) => page.getByRole('main').getByRole('status').filter({ hasText: NOTICE });

test.describe('Shared links to a project', () => {
  test.beforeEach(async ({ page }) => loginAs(page, 'admin'));

  for (const path of ['/progress', '/packages']) {
    test(`${path}: says which project it shows instead`, async ({ page }) => {
      await page.goto(`${path}?project=no-such-project`);
      await expect(notice(page)).toBeVisible();
      await expect(notice(page)).not.toContainText('no-such-project');
      const id = await projectPicker(page).getAttribute('data-value');
      await expect(page).toHaveURL(new RegExp(`[?&]project=${id}`));
    });
  }

  for (const link of ['/?projectIds=no-such-project', '/updates?project=no-such-project', '/submittals?project=no-such-project', '/look-ahead?projectIds=no-such-project', '/subcontractors?projectIds=no-such-project']) {
    test(`${link}: says that it shows all projects`, async ({ page }) => {
      await page.goto(link);
      await expect(notice(page)).toContainText('Showing all projects instead.');
      await expect(page).not.toHaveURL(/no-such-project/);
    });
  }

  test('a project code opens the project, without a notice', async ({ page }) => {
    const id = await projectIdOf(page, 'Tower Residences');
    await page.goto('/progress?project=I128');
    await expect(page).toHaveURL(new RegExp(`[?&]project=${id}`));
    await expect(projectPicker(page)).toHaveAttribute('data-value', id);
    await expect(notice(page)).toHaveCount(0);
  });
});
