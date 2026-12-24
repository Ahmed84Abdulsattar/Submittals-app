import { useTheme, scan, viewportOf, variantName, VARIANTS } from './axe';
import { CHOSEN_PASSWORD, expect, firstAdmin, signIn, test } from './helpers';
import { MATERIALS, MATERIALS_NAME } from './workbooks';

/**
 * Every page on the data app.spec.ts left: it opens without an error, never scrolls sideways and has no serious WCAG 2.1
 * A / AA finding (axe), in the light theme on a laptop and the dark one on a phone.
 */
test.setTimeout(300_000);
test.use({ reducedMotion: 'reduce' });

/**
 * Each page with the document title its route sets (`<title> | Innovo Submittals`) and its h1: the check that it is
 * that page (the project dashboard and settings are headed by the project name).
 */
const PAGES: readonly { path: string; name: string; title: string; heading: string }[] = [
  { path: '/', name: 'dashboard', title: 'Dashboard', heading: 'All projects' },
  { path: `/projects/${MATERIALS.code}?logType=MS`, name: 'project-dashboard', title: 'Project dashboard', heading: MATERIALS_NAME },
  { path: '/progress', name: 'progress', title: 'Progress', heading: 'Progress' },
  { path: '/look-ahead', name: 'look-ahead', title: 'Look-ahead', heading: 'Look-ahead' },
  { path: '/updates', name: 'updates', title: 'Log changes', heading: 'Log changes' },
  { path: '/month-end', name: 'month-end', title: 'Month-end', heading: 'Month-end' },
  { path: '/submittals?logType=MS', name: 'submittals', title: 'Register', heading: 'Register' },
  { path: '/submittals/corrections', name: 'corrections', title: 'Corrections', heading: 'Corrections' },
  { path: '/import', name: 'import', title: 'Import and sync', heading: 'Import and sync' },
  { path: '/import/files', name: 'files', title: 'Files', heading: 'Files' },
  { path: '/import/review', name: 'rows-to-review', title: 'Rows to review', heading: 'Rows to review' },
  { path: '/projects', name: 'projects', title: 'Project settings', heading: 'Project settings' },
  { path: `/projects/${MATERIALS.code}/settings`, name: 'project-settings', title: 'Project settings', heading: MATERIALS_NAME },
  { path: '/issues', name: 'issues', title: 'Issues', heading: 'Issues' },
  { path: '/lessons', name: 'lessons', title: 'Lessons learned', heading: 'Lessons learned' },
  { path: '/packages', name: 'packages', title: 'Packages', heading: 'Packages' },
  { path: '/subcontractors', name: 'subcontractors', title: 'Subcontractors', heading: 'Subcontractors' },
  { path: '/users', name: 'users', title: 'Users', heading: 'Users' },
  { path: '/change-password', name: 'change-password', title: 'Change password', heading: 'Change password' },
];

/** The browser's own line about a request (its status is checked separately), not an error of the page. */
const isRequestNotice = (text: string): boolean =>
  text.startsWith('Failed to load resource') || (text.includes('/api/') && text.endsWith('due to access control checks.'));

for (const variant of VARIANTS) {
  test.describe(variantName(variant), () => {
    test.use({ viewport: viewportOf(variant) });

    test.beforeEach(async ({ context, baseURL }) => {
      await useTheme(context, variant.theme, baseURL);
    });

    test('sign-in', async ({ page }, info) => {
      await page.goto('/login');
      await expect(page.getByLabel('Email')).toBeVisible();
      await scan(page, info, 'login');
    });

    test('every page of the app', async ({ page }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));
      page.on('console', (message) => {
        // A failed request is checked by its status below: a 4xx the page expects (a missing optional record) is not an error.
        // WebKit words a same-site API request cancelled by leaving the page as "… due to access control checks."
        if (message.type() === 'error' && !isRequestNotice(message.text())) errors.push(`${page.url()}: ${message.text()}`);
        else if (/Content.Security.Policy/i.test(message.text())) errors.push(`${page.url()}: ${message.text()}`);
      });
      page.on('response', (response) => {
        if (response.url().includes('/api/') && response.status() >= 500) errors.push(`${page.url()}: ${response.status()} ${response.url()}`);
      });
      await signIn(page, { email: firstAdmin().email, password: CHOSEN_PASSWORD });
      for (const { path, name, title, heading } of PAGES) {
        await test.step(name, async () => {
          await page.goto(path);
          await expect(page).toHaveTitle(`${title} | Innovo Submittals`, { timeout: 30_000 });
          await expect(page.getByRole('heading', { level: 1 }).first(), `${name} heading`).toHaveText(heading, { timeout: 30_000 });
          await scan(page, info, name);
          // The error and not-found screens also have an h1: the page itself must have opened.
          await expect(page.locator('#status-title'), `${name} shows an error screen`).toHaveCount(0);
          const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect.soft(sideways, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        });
      }
      expect(errors).toEqual([]);
    });
  });
}
