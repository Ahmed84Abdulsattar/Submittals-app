import { expect, expectRegisterTotal, expectTableLoaded, loginAs, openRow, projectIdOf, test, uploadLegacyLog } from './helpers';
import { legacySdFile } from './workbooks';

test.setTimeout(120_000);
test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1200 } });

/** Legacy SD rows with several drawings under one Ref. + Rev. are one submittal (ADR-0011, counted per submittal, Q11). */
test('legacy drawing rows of one Ref. + Rev. become one submittal that lists its drawings and keeps the older revision', async ({
  page,
}) => {
  await loginAs(page, 'admin');
  await page.goto('/import', { waitUntil: 'networkidle' });
  await uploadLegacyLog(page, legacySdFile(), { code: 'i121', name: 'Palm Court' });

  const id = await projectIdOf(page, 'Palm Court');
  // LEG-1 has Rev 0 (one drawing) and Rev 1 (two drawings: D1, D2). Latest revisions only: ONE row for LEG-1.
  await page.goto(`/submittals?project=${id}&logType=SD&q=LEG-1`);
  await expectRegisterTotal(page, 1);
  await expectTableLoaded(page);

  const drawer = await openRow(page, 'LEG-1');
  await expect(drawer.getByText(/legacy/i).first()).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Drawings in this submittal' })).toBeVisible();
  const drawings = drawer.getByRole('table', { name: 'Drawings combined into this legacy submittal' });
  await expect(drawings.getByRole('cell', { name: 'D1', exact: true })).toBeVisible();
  await expect(drawings.getByRole('cell', { name: 'D2', exact: true })).toBeVisible();

  await drawer.getByRole('tab', { name: 'Revisions' }).click();
  // v4 vertical ribbon: the node's name starts with its status chip ("C, …"), then "Revision n".
  const history = drawer.getByRole('region', { name: 'Revision history' }).or(drawer);
  // A11Y-D2: names start with the visible chip text, then "revision n" in lower case ("R0 C 21 d: revision 0, …").
  await expect(history.getByRole('button', { name: /revision 0\b/i })).toBeVisible();
  await expect(history.getByRole('button', { name: /revision 1\b/i })).toBeVisible();
});

test('a single-drawing legacy submittal counts once and lists its one drawing', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.goto('/import', { waitUntil: 'networkidle' });
  await uploadLegacyLog(page, legacySdFile(), { code: 'i121', name: 'Palm Court' });

  const id = await projectIdOf(page, 'Palm Court');
  await page.goto(`/submittals?project=${id}&logType=SD&q=LEG-2`);
  await expectRegisterTotal(page, 1);
  const drawer = await openRow(page, 'LEG-2');
  await expect(drawer.getByRole('heading', { name: 'Drawings in this submittal' })).toBeVisible();
});
