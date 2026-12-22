import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * D45 guard: a component class (`.ui-*`) is styled in ONE stylesheet. The Log switch showed a black square because
 * `.ui-thumb` was both the segmented-control thumb (glass.css) and the D43 ProjectThumb tile (project-thumb-field.css).
 * Allowed: theme scopes that several token files extend on purpose.
 */
const SHARED_ON_PURPOSE = new Set(['ui-on-dark', 'ui-thead']);
const dir = resolve(process.cwd(), 'src');

function classesDefinedIn(file: string): Set<string> {
  const css = readFileSync(resolve(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Set<string>();
  // A bare `.ui-x` in a selector list styles the class itself (descendant and state rules are context, not ownership).
  for (const block of css.matchAll(/([^{}]+)\{/g)) {
    for (const selector of (block[1] ?? '').split(',')) {
      const bare = /^\.(ui-[\w-]+)$/.exec(selector.trim());
      if (bare?.[1]) found.add(bare[1]);
    }
  }
  return found;
}

describe('stylesheet class ownership (D45)', () => {
  it('defines every top-level ui-* class in one stylesheet only', () => {
    const owners = new Map<string, string[]>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.css'))) {
      for (const cls of classesDefinedIn(file)) owners.set(cls, [...(owners.get(cls) ?? []), file]);
    }
    const clashes = [...owners].filter(([cls, files]) => files.length > 1 && !SHARED_ON_PURPOSE.has(cls));
    expect(clashes).toEqual([]);
  });

  it('keeps the segmented thumb and the project thumbnail apart', () => {
    expect(classesDefinedIn('glass.css').has('ui-segment-thumb')).toBe(true);
    expect(classesDefinedIn('glass.css').has('ui-thumb')).toBe(false);
    expect(classesDefinedIn('project-thumb-field.css').has('ui-thumb')).toBe(true);
  });
});
