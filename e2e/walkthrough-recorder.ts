import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';

/**
 * Recorder of the stakeholder walkthrough (scripts/demo/build-walkthrough.mjs turns its output into one HTML file).
 * Each step is a viewport screenshot (JPEG) plus the box of the element the reader clicks to reach the next step.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StepGroup = 'Overview' | 'Logs' | 'Import' | 'Follow-up' | 'Admin';

export interface StepMeta {
  id: string;
  group: StepGroup;
  title: string;
  caption: string;
}

export interface RecordedStep extends StepMeta {
  image: string;
  width: number;
  height: number;
  hotspot: Box | null;
}

export interface ShotOptions {
  /** Scrolled to the centre of the window first when it is not fully visible (the hotspot is used otherwise). */
  focus?: Locator;
  /** Where the focus element lands when it has to be scrolled (default centre). */
  block?: 'start' | 'center' | 'end';
}

/** Waits until tables are loaded, fonts and images are ready and transitions have settled. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  // Park the pointer on the canvas edge (outside the side panel): no hover tooltip in the shot.
  await page.mouse.move(4, 450);
  await page.locator('[aria-busy="true"]').first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => undefined);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const pending = Array.from(document.images).filter((img) => !img.complete);
    await Promise.all(pending.map((img) => new Promise((resolve) => { img.addEventListener('load', resolve); img.addEventListener('error', resolve); })));
  });
  await page.waitForTimeout(600);
}

/** Scrolls the element to the middle of the window when part of it is outside. */
export async function ensureInView(page: Page, target: Locator, block: 'start' | 'center' | 'end' = 'center'): Promise<void> {
  const box = await target.boundingBox({ timeout: 15_000 });
  const viewport = page.viewportSize();
  if (box === null || viewport === null) return;
  if (box.y >= 0 && box.y + box.height <= viewport.height) return;
  await target.evaluate((el, b) => el.scrollIntoView({ block: b, inline: 'nearest' }), block);
  await page.waitForTimeout(300);
}

/** The element's box clipped to the window, or null when it is not on screen. */
async function boxOf(page: Page, target: Locator): Promise<Box | null> {
  const box = await target.boundingBox({ timeout: 15_000 });
  const viewport = page.viewportSize();
  if (box === null || viewport === null) return null;
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const w = Math.min(viewport.width, box.x + box.width) - x;
  const h = Math.min(viewport.height, box.y + box.height) - y;
  if (w <= 0 || h <= 0) return null;
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

export class Recorder {
  private readonly steps: RecordedStep[] = [];

  constructor(private readonly outDir: string) {
    mkdirSync(outDir, { recursive: true });
  }

  /** Screenshot of the window and the hotspot box; steps.json is rewritten after every step (partial runs keep it). */
  async shot(page: Page, meta: StepMeta, hotspot: Locator | null, options: ShotOptions = {}): Promise<void> {
    const focus = options.focus ?? hotspot;
    if (focus !== null) await ensureInView(page, focus.first(), options.block);
    await settle(page);
    const number = String(this.steps.length + 1).padStart(2, '0');
    const image = `${number}-${meta.id}.jpg`;
    await page.screenshot({ path: join(this.outDir, image), type: 'jpeg', quality: 82 });
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    const box = hotspot === null ? null : await boxOf(page, hotspot.first());
    this.steps.push({ ...meta, image, width: viewport.width, height: viewport.height, hotspot: box });
    writeFileSync(join(this.outDir, 'steps.json'), JSON.stringify(this.steps, null, 2));
  }

  get count(): number {
    return this.steps.length;
  }
}
