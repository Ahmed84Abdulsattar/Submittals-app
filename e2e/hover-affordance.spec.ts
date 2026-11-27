import { loginAs, test, expect } from './helpers';
import { ROUTES } from './routes';

/** D28: every clickable element shows a pointer cursor, and (sampled) a visible hover change. */
const INTERACTIVE = [
  'button',
  'a[href]',
  '[role="button"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="link"]',
  'summary',
  'label[for]',
  'select',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'input[type="file"]',
  'input[type="date"]',
  '[data-clickable]',
].join(',');

const PROPS = ['backgroundColor', 'color', 'boxShadow', 'borderColor', 'textDecorationLine', 'textDecorationThickness', 'opacity', 'transform'] as const;
const HOVER_SAMPLE = 12;

interface Found {
  readonly index: number;
  readonly label: string;
  readonly cursor: string;
  readonly disabled: boolean;
}

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.setTimeout(90_000);

for (const route of ROUTES) {
  test(`hover affordance ${route.name}`, async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto(route.path, { waitUntil: 'networkidle' });

    // One pass in the page: every visible, non-inert interactive element with its cursor.
    const found: Found[] = await page.evaluate((selector) => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
      return nodes
        .map((e, index) => ({ e, index }))
        .filter(({ e }) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.closest('[inert]'))
        .slice(0, 80)
        .map(({ e, index }) => {
          const disabled = (e as HTMLButtonElement).disabled === true || e.getAttribute('aria-disabled') === 'true';
          const name = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
          return { index, disabled, cursor: getComputedStyle(e).cursor, label: `${e.tagName.toLowerCase()}[${e.getAttribute('role') ?? ''}] "${name}"` };
        });
    }, INTERACTIVE);

    const failures = found
      .filter((f) => f.cursor !== (f.disabled ? 'not-allowed' : 'pointer'))
      .map((f) => `${route.name}: ${f.label} cursor ${f.cursor}, expected ${f.disabled ? 'not-allowed' : 'pointer'}`);

    // Sampled hover check: a hover must visibly change the element; covered elements are skipped, never waited on.
    const all = page.locator(INTERACTIVE);
    for (const f of found.filter((x) => !x.disabled).slice(0, HOVER_SAMPLE)) {
      const el = all.nth(f.index);
      const read = () => el.evaluate((node, props) => {
        const s = getComputedStyle(node as HTMLElement);
        return props.map((p) => s[p as never] as string).join('|');
      }, [...PROPS]);
      await page.mouse.move(0, 0);
      const before = await read();
      const hovered = await el.hover({ timeout: 1_500 }).then(() => true, () => false);
      if (!hovered) continue;
      await page.waitForTimeout(400);
      if ((await read()) === before) failures.push(`${route.name}: ${f.label} shows no hover change`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
}
