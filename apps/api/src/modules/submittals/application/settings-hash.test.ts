import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testSettings } from '../domain/rows.fixture';
import { settingsHashOf } from './settings-hash';

const wholeHashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('base64');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('settingsHashOf', () => {
  it('is the sha256 of the whole settings as JSON, so stamps stored before stay valid', () => {
    const settings = testSettings();
    expect(settingsHashOf(settings)).toBe(wholeHashOf(settings));
    const withAliases = { ...settings, subcontractorAliases: [{ fromKey: 'a', toKey: 'b', toName: 'B' }] };
    expect(settingsHashOf(withAliases)).toBe(wholeHashOf(withAliases));
    expect(settingsHashOf({ ...settings, subcontractorAliases: undefined })).toBe(wholeHashOf(settings));
  });

  it('equal settings, equal hash; a changed header value or list, another hash', () => {
    const settings = testSettings();
    expect(settingsHashOf({ ...settings })).toBe(settingsHashOf(testSettings()));
    expect(settingsHashOf({ ...settings, reviewDaysRev0: 15 })).not.toBe(settingsHashOf(settings));
    expect(settingsHashOf({ ...settings, categories: settings.categories.slice(1) })).not.toBe(settingsHashOf(settings));
  });

  it('writes a shared list out once, never the whole settings of each project', () => {
    const shared = testSettings();
    const projects = [1, 2, 3].map((n) => ({ ...shared, reviewDaysRev0: n }));
    settingsHashOf(projects[0] ?? shared);
    const stringify = vi.spyOn(JSON, 'stringify');
    for (const project of projects) settingsHashOf(project);
    const args = stringify.mock.calls.map(([value]) => value);
    expect(args.filter((value) => projects.includes(value as typeof shared))).toEqual([]);
    expect(args.filter((value) => value === shared.materialItems)).toEqual([]);
  });
});
