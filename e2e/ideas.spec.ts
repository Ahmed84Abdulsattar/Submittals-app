import type { Locator, Page } from '@playwright/test';
import { expect, loginAs, logout, test } from './helpers';

test.setTimeout(90_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });

const TITLE = 'Label every pallet by e2e';

/** Opens an idea in place and returns its region. */
async function openIdea(page: Page, title: string): Promise<Locator> {
  const region = page.getByRole('region', { name: title, exact: true });
  if (!(await region.isVisible())) await page.getByRole('button', { name: title, exact: true }).click();
  await expect(region).toBeVisible();
  return region;
}

test('an engineer posts an idea, votes and comments; an admin accepts it with a note and deletes it', async ({ page }) => {
  await loginAs(page, 'engineer');
  await page.goto('/ideas', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'New idea' }).click();
  const form = page.getByRole('dialog', { name: 'New idea' });
  await form.getByLabel('Title').fill(TITLE);
  await form.getByLabel('Description').fill('The stores team finds materials faster.');
  await form.getByRole('button', { name: 'Post idea' }).click();
  await expect(page.getByText('Idea posted')).toBeVisible();

  const vote = page.getByRole('button', { name: new RegExp(`vote for "${TITLE}"`) });
  await vote.click();
  await expect(vote).toHaveAttribute('aria-pressed', 'true');
  await expect(vote).toContainText('1');
  const mine = await openIdea(page, TITLE);
  await mine.getByLabel('Add a comment').fill('I can print the labels.');
  await mine.getByRole('button', { name: 'Post comment' }).click();
  await expect(mine.getByRole('listitem').filter({ hasText: 'I can print the labels.' })).toBeVisible();
  await expect(mine.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(mine.getByRole('form', { name: 'Set the status' })).toHaveCount(0);

  await logout(page);
  await loginAs(page, 'admin');
  await page.goto('/ideas', { waitUntil: 'networkidle' });
  const idea = await openIdea(page, TITLE);
  await idea.getByLabel('New status').selectOption({ label: 'Accepted' });
  await idea.getByLabel('Note (optional)').fill('Starts in January.');
  await idea.getByRole('button', { name: 'Save status' }).click();
  await expect(page.getByText('Status saved')).toBeVisible();
  await expect(idea.getByRole('paragraph').filter({ hasText: 'Starts in January.' })).toBeVisible();
  await idea.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete idea' }).click();
  await expect(page.getByRole('button', { name: TITLE, exact: true })).toHaveCount(0);
});

test('a viewer reads ideas and comments without any write control', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, 'viewer');
  await page.goto('/ideas', { waitUntil: 'networkidle' });
  const idea = await openIdea(page, 'One shared sample room for all towers');
  await expect(idea.getByText('This would also save the courier trips to the consultant.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New idea' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /vote for/ })).toHaveCount(0);
  await expect(idea.getByRole('textbox')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});
