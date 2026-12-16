import type { Locator, Page } from '@playwright/test';
import { ACCOUNTS, expect, lessonTitleOf, lessonToggle, loginAs, logout, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

const TITLE = 'Late crane booking by e2e';

/** Names of the seeded demo projects: lessons are company-wide (D46), so none appears on the page. */
const SEED_PROJECT_NAMES = /Tower Residences|Marina Heights|Palm Court|Harbour Gate/;

/** D46: no project filter, field, tag or project name on the page (or in an open form). */
async function expectNoProjectControl(page: Page): Promise<void> {
  for (const scope of [page.getByRole('main'), page.getByRole('dialog')]) {
    await expect(scope.getByRole('combobox', { name: /project/i })).toHaveCount(0);
    await expect(scope.getByLabel('Project', { exact: true })).toHaveCount(0);
    await expect(scope.getByText(SEED_PROJECT_NAMES)).toHaveCount(0);
  }
}

/** Creates a company-wide lesson (D46: the form has no project field). */
async function createLesson(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New lesson' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill(title);
  await expectNoProjectControl(page);
  await form.getByLabel('Date').fill('2026-10-15');
  await form.getByLabel('Description').fill('The crane slot was booked after the pour date.');
  await form.getByLabel('Recommendation').fill('Book crane slots at the kick-off meeting.');
  await form.getByRole('button', { name: 'Save lesson' }).click();
  await expect(page.getByText('Lesson saved')).toBeVisible();
}

/** v4 round 2: a lesson reads in place (the row expands to a region named by its title); it may still be open from the previous step. */
async function openDetail(page: Page, title: string): Promise<Locator> {
  const row = page.getByRole('region', { name: title, exact: true });
  if (!(await row.isVisible())) await card(page, title).click();
  await expect(row.getByRole('button', { name: 'Delete' })).toBeVisible();
  return row;
}

const card = (page: Page, title: string) => lessonToggle(page, title);

test.describe('admin manages lessons', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/lessons', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Lessons learned', level: 1 })).toBeVisible();
  });

  test('create: the lesson is listed first with its author and no project (D46)', async ({ page }) => {
    await createLesson(page, TITLE);
    const first = page.getByRole('list', { name: 'Lessons' }).getByRole('listitem').first();
    await expect(first).toContainText(TITLE);
    await expect(first).toContainText(`by ${ACCOUNTS.admin.name}`);
    await expect(first).toContainText('Draft');
    await expect(first).not.toContainText(SEED_PROJECT_NAMES);
    await expectNoProjectControl(page);
  });

  test('a lesson without a title is refused', async ({ page }) => {
    await page.getByRole('button', { name: 'New lesson' }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Save lesson' }).click();
    await expect(form.getByText('Enter the title.')).toBeVisible();
    await expect(form).toBeVisible();
  });

  test('edit and delete (with confirmation)', async ({ page }) => {
    await createLesson(page, TITLE);
    await (await openDetail(page, TITLE)).getByRole('button', { name: 'Edit' }).click();
    const form = page.getByRole('dialog');
    await expect(form.getByLabel('Title')).toBeVisible();
    await expectNoProjectControl(page);
    await form.getByLabel('Title').fill(TITLE + ' (edited)');
    await form.getByRole('button', { name: 'Save lesson' }).click();
    await expect(card(page, TITLE + ' (edited)')).toBeVisible();
    await expect(card(page, TITLE)).toHaveCount(0);

    await (await openDetail(page, TITLE + ' (edited)')).getByRole('button', { name: 'Delete' }).click();
    const confirm = page.getByRole('dialog', { name: /^Delete "/ });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Keep it' }).click();
    await expect(card(page, TITLE + ' (edited)')).toBeVisible();

    await (await openDetail(page, TITLE + ' (edited)')).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog', { name: /^Delete "/ }).getByRole('button', { name: 'Delete lesson' }).click();
    await expect(page.getByText('Lesson deleted')).toBeVisible();
    await expect(card(page, TITLE + ' (edited)')).toHaveCount(0);
  });

  test('search finds the lesson; there is no Project filter (D46)', async ({ page }) => {
    await createLesson(page, TITLE);
    await expect(card(page, TITLE)).toBeVisible();
    await expectNoProjectControl(page);

    await page.getByLabel('Search lessons').fill('zzz-no-such-lesson');
    await expect(page.getByText('No lessons match these filters')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await page.getByLabel('Search lessons').fill('crane booking by e2e');
    await expect(card(page, TITLE)).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(card(page, TITLE)).toBeVisible();
  });
});

test('review: an engineer submits, the admin returns it with a note, then approves it for everybody (ADR-0022)', async ({ page }) => {
  const enter = async (who: 'engineer' | 'admin' | 'viewer') => {
    await loginAs(page, who);
    await page.goto('/lessons', { waitUntil: 'networkidle' });
    await expect(page.getByRole('list', { name: 'Lessons' })).toBeVisible({ timeout: 30_000 });
  };
  const openRow = async () => {
    await card(page, TITLE).click();
    return page.getByRole('region', { name: TITLE, exact: true });
  };
  await enter('engineer');
  await createLesson(page, TITLE);
  await (await openRow()).getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('Submitted for review', { exact: true })).toBeVisible();
  await logout(page);

  await enter('admin');
  await page.getByRole('button', { name: /^Waiting for review/ }).click();
  await (await openRow()).getByRole('button', { name: 'Return', exact: true }).click();
  const note = page.getByRole('dialog', { name: `Return "${TITLE}"` });
  await note.getByLabel('What must change').fill('Name the crane.');
  await note.getByRole('button', { name: 'Return with note' }).click();
  await expect(page.getByText('Returned to the author')).toBeVisible();
  await logout(page);

  await enter('engineer');
  const returned = await openRow();
  await expect(returned.getByText('Name the crane.')).toBeVisible();
  await returned.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('Submitted for review', { exact: true })).toBeVisible();
  await logout(page);

  await enter('admin');
  await (await openRow()).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('Lesson approved')).toBeVisible();
  await logout(page);

  await enter('viewer');
  await expect((await openRow()).getByText(`Approved by ${ACCOUNTS.admin.name}`)).toBeVisible();
});

test('a viewer sees the lessons read-only', async ({ page }) => {
  await loginAs(page, 'viewer');
  await page.goto('/lessons', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Lessons learned', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New lesson' })).toHaveCount(0);
  // v4 round 2: the lesson opens in place (no drawer); a reader gets no Edit / Delete in the open row.
  const first = page.getByRole('list', { name: 'Lessons' }).getByRole('listitem').first().locator('button[data-lesson-toggle]');
  await expect(first).toBeVisible({ timeout: 30_000 });
  const title = await lessonTitleOf(first);
  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const row = page.getByRole('region', { name: title, exact: true });
  await expect(row).toBeVisible();
  await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expectNoProjectControl(page);
});
