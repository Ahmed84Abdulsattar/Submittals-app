import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { envSchema } from './env.schema';
import { loadConfig } from './load-config';

/** CONTRIBUTING.md §2b: `.env.example` documents every variable the API reads, and its values form a valid dev config. */
const EXAMPLE = fileURLToPath(new URL('../../../../../.env.example', import.meta.url));

const parse = (text: string) => {
  const values: Record<string, string> = {};
  const documented = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const active = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    const commented = /^#\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (active?.[1] !== undefined) {
      values[active[1]] = (active[2] ?? '').trim();
      documented.add(active[1]);
    } else if (commented?.[1] !== undefined) {
      documented.add(commented[1]);
    }
  }
  return { values, documented };
};

// Skipped only while the file is absent (it is added by hand). Once present it is enforced.
describe.skipIf(!existsSync(EXAMPLE))('.env.example', () => {
  const { values, documented } = existsSync(EXAMPLE)
    ? parse(readFileSync(EXAMPLE, 'utf8'))
    : { values: {}, documented: new Set<string>() };

  it('documents every variable of the API config schema', () => {
    const missing = Object.keys(envSchema.shape).filter((name) => !documented.has(name));
    expect(missing).toEqual([]);
  });

  it('is a valid development configuration as it stands', () => {
    expect(() => loadConfig(values)).not.toThrow();
  });
});
