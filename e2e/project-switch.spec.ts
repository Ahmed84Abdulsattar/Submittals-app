import type { Locator, Page } from '@playwright/test';
import { expect, loginAs, test } from './helpers';

/**
 * D55 (24 Nov): choosing another project in a page's Project select feels instant. On every page with one, a switch
 * does not go to the Next server (no RSC round trip: the URL is updated in the browser), does not replay the page
 * entrance, keeps the previous figures on screen (no skeleton) until the new ones arrive, and the select shows the new
 * project within 100 ms. `PERF_LOG=1` prints each switch: control (select shows the choice), data (first frame with
 * the new answers on screen: nothing busy, no skeleton), settle (last DOM change, chart animations included).
 */
interface SwitchMetrics {
  controlMs: number;
  dataMs: number;
  settleMs: number;
  skeleton: boolean;
  /** Where the first skeleton was (a short path of the elements around it), for the log. */
  skeletonAt: string;
  entranceReplays: number;
  rscRequests: number;
}
type PageMetrics = Omit<SwitchMetrics, 'rscRequests'>;

const main = (page: Page) => page.getByRole('main');
const projectSelect = (page: Page): Locator => main(page).getByRole('combobox', { name: 'Project', exact: true });

/** Runs in the page: watches from the click on an option until the screen has been quiet for `quiet` ms. */
function watchInPage(quiet: number): Promise<PageMetrics> {
  const pathOf = (el: Element): string => {
    const names: string[] = [];
    for (let e: Element | null = el; e && e.tagName !== 'MAIN' && names.length < 6; e = e.parentElement) {
      const label = e.getAttribute('aria-label') ?? e.getAttribute('data-testid') ?? e.getAttribute('role');
      names.push(label ? `${e.tagName.toLowerCase()}[${label}]` : e.tagName.toLowerCase());
    }
    return names.reverse().join(' > ');
  };
  return new Promise((resolve) => {
    const root = document.querySelector('main') ?? document.body;
    const startShell = document.querySelector('[data-entrance]');
    const m = { t0: -1, wanted: '', control: -1, data: -1, last: -1, skeleton: false, skeletonAt: '', replays: 0, remounted: false };
    const observer = new MutationObserver((records) => {
      if (m.t0 < 0) return;
      m.last = performance.now();
      for (const r of records) {
        const v = r.type === 'attributes' && r.attributeName === 'data-entrance' ? (r.target as Element).getAttribute('data-entrance') : null;
        if (v === 'full' || v === 'fast') m.replays += 1;
      }
      if (!m.remounted && document.querySelector('[data-entrance]') !== startShell) {
        m.remounted = true;
        m.replays += 1;
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const onChoose = (e: Event) => {
      const option = e.target instanceof Element ? e.target.closest('[role="option"]') : null;
      if (option === null) return;
      document.removeEventListener('click', onChoose, true);
      m.t0 = performance.now();
      m.last = m.t0;
      m.wanted = option.getAttribute('data-value') ?? '';
    };
    document.addEventListener('click', onChoose, true);
    const frame = () => {
      const now = performance.now();
      if (m.t0 >= 0) {
        const shown = Array.from(root.querySelectorAll('input[role="combobox"]')).some((c) => c.getAttribute('data-value') === m.wanted);
        if (shown && m.control < 0) m.control = now;
        if (!shown) m.control = -1;
        const bone = root.querySelector('.ui-skeleton');
        const loading = bone !== null;
        if (bone && !m.skeleton) m.skeletonAt = pathOf(bone);
        if (loading) m.skeleton = true;
        const busy = loading || root.querySelector('[aria-busy="true"]') !== null;
        if (!busy && shown && m.data < 0) m.data = now;
        if (busy) m.data = -1;
        if (!busy && now - m.last > quiet) {
          observer.disconnect();
          const rel = (t: number) => (t < 0 ? -1 : Math.round(t - m.t0));
          resolve({
            controlMs: rel(m.control),
            dataMs: rel(m.data),
            settleMs: rel(m.last),
            skeleton: m.skeleton,
            skeletonAt: m.skeletonAt,
            entranceReplays: m.replays,
          });
          return;
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function watchSwitch(page: Page, label: string, quietMs = 600): Promise<SwitchMetrics> {
  const rsc: string[] = [];
  const onRequest = (r: { url: () => string; headers: () => Record<string, string> }) => {
    const headers = r.headers();
    // A link that Next loads ahead is not part of the switch: nothing waits for it.
    const ahead = 'next-router-prefetch' in headers || 'next-router-segment-prefetch' in headers;
    if (!ahead && (headers['rsc'] === '1' || r.url().includes('_rsc='))) rsc.push(r.url());
  };
  page.on('request', onRequest);
  const watching = page.evaluate(watchInPage, quietMs);
  await projectSelect(page).click();
  await projectSelect(page).fill(label);
  await page.getByRole('option').filter({ hasText: label }).first().click();
  const result = await watching;
  page.off('request', onRequest);
  const metrics = { ...result, rscRequests: rsc.length };
  if (process.env.PERF_LOG) console.log(`[switch] ${new URL(page.url()).pathname} -> ${label} ${JSON.stringify(metrics)}`);
  return metrics;
}

/** Two choices of the picker: its first two projects, else All projects and its one project (as "code name" text). */
async function twoChoices(page: Page): Promise<[string, string]> {
  await projectSelect(page).click();
  const options = await page
    .getByRole('option')
    .evaluateAll((els) => els.map((el) => ({ value: el.getAttribute('data-value') ?? '', label: (el.textContent ?? '').trim() })));
  await page.keyboard.press('Escape');
  const projects = options.filter((o) => o.value !== '').map((o) => o.label);
  const all = options.find((o) => o.value === '')?.label ?? '';
  return projects.length >= 2 ? [projects[0] ?? '', projects[1] ?? ''] : [all, projects[0] ?? ''];
}

/** One warm-up switch (the dev server compiles, caches fill), then three measured ones; returns the last choice. */
async function expectInstant(page: Page, choices?: [string, string]): Promise<string> {
  const [from, to] = choices ?? (await twoChoices(page));
  await watchSwitch(page, from);
  const runs = [await watchSwitch(page, to), await watchSwitch(page, from), await watchSwitch(page, to)];
  for (const m of runs) {
    expect.soft(m.rscRequests, 'no server round trip').toBe(0);
    expect.soft(m.entranceReplays, 'entrance not replayed').toBe(0);
    expect.soft(m.skeleton, 'previous figures stay, no skeleton').toBe(false);
    expect.soft(m.controlMs, 'select shows the choice at once').toBeGreaterThanOrEqual(0);
    expect.soft(m.controlMs, 'select shows the choice at once').toBeLessThan(100);
  }
  return to;
}

test.describe('Project switch is instant (D55)', () => {
  test.beforeEach(async ({ page }) => loginAs(page, 'admin'));

  test('Register', async ({ page }) => {
    await page.goto('/submittals');
    await expect(projectSelect(page)).toBeVisible();
    await expectInstant(page);
  });

  test('Portfolio dashboard', async ({ page }) => {
    await page.goto('/');
    await expect(projectSelect(page)).toBeVisible();
    await expectInstant(page);
  });

  test('Project dashboard', async ({ page }) => {
    await page.goto('/projects/i128');
    await expect(projectSelect(page)).toBeVisible();
    // The option reads "<code> <name>", the page title only the name.
    const to = (await expectInstant(page)).replace(/^\S+ /, '');
    const title = main(page).getByRole('heading', { level: 1 }).first();
    await expect(title).toContainText(to);
    await page.reload();
    await expect(title).toContainText(to);
  });

  test('Progress', async ({ page }) => {
    await page.goto('/progress');
    await expect(projectSelect(page)).toBeVisible();
    // Two projects on the same log: a switch to a project without the log on screen also switches the log, which
    // remounts the month detail (keyed by month and log) and shows its skeleton once.
    await expectInstant(page, ['Tower Residences', 'Marina Heights']);
  });

  test('Subcontractors', async ({ page }) => {
    await page.goto('/subcontractors');
    await expect(projectSelect(page)).toBeVisible();
    await expectInstant(page);
  });

  test('Subcontractor page', async ({ page }) => {
    await page.goto('/subcontractors');
    await main(page).getByRole('row').nth(1).click();
    await expect(page).toHaveURL(/\/subcontractors\/[^/?]+/);
    await expect(projectSelect(page)).toBeVisible();
    await expectInstant(page);
  });
});
