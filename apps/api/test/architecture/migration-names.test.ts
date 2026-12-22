import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOLDERS_BEFORE_RULE, HAND_NUMBERED, migrationNameProblems, stampTime } from './migration-names';

const MIGRATIONS = resolve(import.meta.dirname, '../../prisma/migrations');
const onDisk = readdirSync(MIGRATIONS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

describe('migration folder names', () => {
  it('keep the applied order: no folder sorts before an applied one or runs ahead of the calendar', () => {
    expect(migrationNameProblems(onDisk, Date.now())).toEqual([]);
  });
});

describe('the migration name rule', () => {
  const today = stampTime('20261221120000');
  /** The folders as they were on 21 Dec 2026 (old names stand in for the folders before the rule date). */
  const old = Array.from({ length: FOLDERS_BEFORE_RULE }, (_, i) => `202611011000${String(i).padStart(2, '0')}_old_${i}`);
  const folders = [...old, ...HAND_NUMBERED];

  it('accepts the folders of 21 Dec 2026 and the next hand-numbered step', () => {
    expect(migrationNameProblems(folders, today)).toEqual([]);
    expect(migrationNameProblems([...folders, '20261225110000_next_step'], today)).toEqual([]);
  });

  it('refuses a folder named from the clock that sorts before the hand-numbered ones', () => {
    expect(migrationNameProblems([...folders, '20261221153000_generated'], today)).toHaveLength(1);
  });

  it('refuses a folder dated in the past, before the rule date', () => {
    expect(migrationNameProblems([...folders, '20261201100000_back_dated'], today)).toHaveLength(1);
  });

  it('refuses a folder that jumps more than a day ahead', () => {
    expect(migrationNameProblems([...folders, '20270115100000_far_ahead'], today)).toHaveLength(1);
    expect(migrationNameProblems([...folders, '20270115100000_from_the_clock'], stampTime('20270115090000'))).toEqual([]);
  });

  it('refuses bad names, equal stamps and a renamed applied folder', () => {
    expect(migrationNameProblems([...folders, '20261226100000-Bad Name'], today)).toHaveLength(1);
    expect(migrationNameProblems([...folders, '20261225100000_twin'], today).length).toBeGreaterThan(0);
    const renamed = folders.map((name) => (name === HAND_NUMBERED[5] ? '20261225100000_renamed' : name));
    expect(migrationNameProblems(renamed, today).length).toBeGreaterThan(0);
  });
});
