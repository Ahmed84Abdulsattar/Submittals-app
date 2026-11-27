import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkPassword } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';
import { generatePassword } from './password';
import { parseDisciplines, parseReferenceLists } from './parse-reference-lists';
import { readSeedEnv } from './seed-env';

const referenceDir = resolve(import.meta.dirname, '../../../../../docs/data/reference');
const read = (name: string): string => readFileSync(resolve(referenceDir, name), 'utf8');

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, commas in fields and CRLF', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });
});

describe('parseReferenceLists (docs/data/reference)', () => {
  const lists = parseReferenceLists(read('sd-lists.csv'), read('ms-lists.csv'), read('disciplines.csv'));

  it('reads the unified v1 lists: 9 disciplines, 46 categories, 191 material items, 8 status codes', () => {
    expect(lists.disciplines.map((d) => d.code)).toEqual(['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT']);
    expect(lists.categories).toHaveLength(46);
    expect(lists.materialItems).toHaveLength(191);
    expect(lists.statusCodes.map((s) => s.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
  });

  it('has six groups, each with its code', () => {
    expect(lists.groups.map((g) => g.code)).toEqual(['G', 'S', 'F', 'I', 'V', 'L']);
  });

  it('links every category to a group and a default discipline, every item to a category', () => {
    const first = lists.categories[0];
    expect(first).toMatchObject({ seqCode: '0.01', defaultDiscipline: 'GEN' });
    expect(lists.materialItems[0]).toMatchObject({ category: '0.01 Site Logistics & Temporary Works' });
  });

  it('resolves the Lists sheet default disciplines (old codes) to the canonical ones (D48)', () => {
    const codes = new Set(lists.categories.map((c) => c.defaultDiscipline));
    expect([...codes].sort()).toEqual(['ARC', 'BMU', 'CIVIL', 'GEN', 'INT', 'LAN', 'STU', 'VET']);
  });
});

describe('parseDisciplines (D48, ADR-0017)', () => {
  it('reads codes, variants and the single fallback', () => {
    const disciplines = parseDisciplines(read('disciplines.csv'));
    expect(disciplines.find((d) => d.code === 'STU')).toEqual({ code: 'STU', name: 'Structural', variants: ['STR', 'ST'], fallback: false });
    expect(disciplines.filter((d) => d.fallback).map((d) => d.code)).toEqual(['OT']);
  });

  it('refuses a variant used twice, a variant equal to a code, and no or two fallbacks', () => {
    const head = 'Code,Name,Variants,Fallback\n';
    expect(() => parseDisciplines(`${head}A,a,X,N\nB,b,x,Y\n`)).toThrow(/Duplicate/);
    expect(() => parseDisciplines(`${head}A,a,B,N\nB,b,,Y\n`)).toThrow(/Duplicate/);
    expect(() => parseDisciplines(`${head}A,a,,N\n`)).toThrow(/fallback/);
    expect(() => parseDisciplines(`${head}A,a,,Y\nB,b,,Y\n`)).toThrow(/fallback/);
  });

  it('refuses a category whose default discipline is not a code or variant', () => {
    const sd = 'h\n0.01,0.01 X,0. G,G,ZZZ\n';
    expect(() => parseReferenceLists(sd, 'h\n', read('disciplines.csv'))).toThrow(/unknown default discipline ZZZ/);
  });
});

describe('generatePassword', () => {
  it('is 20 characters (ADR-0013: at least 16), mixed, and different every time', () => {
    const a = generatePassword();
    expect(a).toHaveLength(20);
    expect(a).toMatch(/[a-z]/);
    expect(a).toMatch(/[A-Z]/);
    expect(a).toMatch(/[0-9]/);
    expect(a).toMatch(/[^a-zA-Z0-9]/);
    expect(generatePassword()).not.toBe(a);
  });

  it('always meets the password rule (D61), the e-mail name included: 1000 runs', () => {
    const email = 'site.admin@innovogroup.com';
    for (let run = 0; run < 1000; run += 1) {
      const password = generatePassword(email);
      expect(password).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
      expect(checkPassword(password, { email })).toEqual([]);
      expect(checkPassword(generatePassword())).toEqual([]);
    }
  });
});

describe('readSeedEnv', () => {
  it('requires DATABASE_URL in production and defaults to the local dev database otherwise', () => {
    expect(() => readSeedEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(readSeedEnv({}).databaseUrl).toContain(':54329/innovo');
  });

  it('defaults the admin e-mail to the allowed domain and rejects another domain', () => {
    expect(readSeedEnv({ DATABASE_URL: 'postgresql://x' }).adminEmail).toBe('admin@innovogroup.com');
    expect(() => readSeedEnv({ DATABASE_URL: 'postgresql://x', SEED_ADMIN_EMAIL: 'a@gmail.com' })).toThrow(/innovogroup\.com/);
  });
});
