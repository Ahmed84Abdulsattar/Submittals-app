import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DOMAIN_ERROR_PROBLEM } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { DomainProblems } from './common';
import { DOMAIN_PROBLEM_TABLES } from './domain-problems';

const ROOTS = [resolve(import.meta.dirname, 'modules'), resolve(import.meta.dirname, '../../../packages/domain/src')];

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !/\.(test|fixture)\.ts$/.test(entry.name) ? [path] : [];
  });

/** Every `readonly code = '...'` right below a class that extends an error class: the codes the code base raises. */
const ERROR_CODE = /class \w+ extends \w*Error \{\s*readonly code = '([A-Z0-9_]+)'/g;

const raisedCodes = (): Set<string> =>
  new Set(ROOTS.flatMap(sourceFiles).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(ERROR_CODE)].map((m) => m[1] ?? '')));

const tables = [DOMAIN_ERROR_PROBLEM, ...DOMAIN_PROBLEM_TABLES];
const tablesListing = (code: string): number => tables.filter((table) => Object.hasOwn(table, code)).length;

describe('the domain error tables of the problem filter', () => {
  const raised = raisedCodes();

  it('finds the errors of the modules and of packages/domain', () => {
    for (const code of ['PROJECT_NOT_FOUND', 'REGISTER_INDEX_BUSY', 'PASSWORD_TOO_WEAK', 'FIELD_NOT_CORRECTABLE']) expect(raised).toContain(code);
  });

  it('list every domain error code in exactly one table', () => {
    const wrong = [...raised].filter((code) => tablesListing(code) !== 1).map((code) => `${code}: ${tablesListing(code)}`);
    expect(wrong).toEqual([]);
  });

  it('list no code that nothing raises', () => {
    const unknown = tables.flatMap((table) => Object.keys(table)).filter((code) => !raised.has(code));
    expect(unknown).toEqual([]);
  });

  it('load into one lookup at start', () => {
    expect(() => new DomainProblems(DOMAIN_PROBLEM_TABLES)).not.toThrow();
  });
});
