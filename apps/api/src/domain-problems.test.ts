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

/** The start of every class declaration, and whether the class extends an error class (`FooError`, `errors.FooError<T>`). */
const CLASS_START = /\bclass\s+\w+/g;
const ERROR_CLASS = /^class\s+\w+(?:\s*<[^{]*>)?\s+extends\s+[\w.]*Error\b/;
/** `readonly code = 'X'` as a class member, however it is written: modifiers, a type, any quote, `as const`. */
const CODE_MEMBER = /\breadonly\s+code\s*(?::[^=;]+)?=\s*['"`]([A-Z0-9_]+)['"`]/;

/**
 * The codes the error classes of a source text declare. A class runs to the next class declaration, so the code may sit
 * anywhere in its body and the layout (line breaks, member order, quotes) does not matter.
 */
function errorCodesOf(source: string): string[] {
  const starts = [...source.matchAll(CLASS_START)].map((m) => m.index);
  return starts.flatMap((start, i) => {
    const text = source.slice(start, starts[i + 1] ?? source.length);
    const code = ERROR_CLASS.test(text) ? CODE_MEMBER.exec(text)?.[1] : undefined;
    return code === undefined ? [] : [code];
  });
}

const raisedCodes = (): Set<string> =>
  new Set(ROOTS.flatMap(sourceFiles).flatMap((file) => errorCodesOf(readFileSync(file, 'utf8'))));

const tables = [DOMAIN_ERROR_PROBLEM, ...DOMAIN_PROBLEM_TABLES];
const tablesListing = (code: string): number => tables.filter((table) => Object.hasOwn(table, code)).length;

describe('reading the error codes of a source file', () => {
  it('finds the code whatever the formatting of the class', () => {
    const source = [
      "export class PlainError extends DomainError { readonly code = 'PLAIN'; }",
      'export class SpreadError\n  extends SubmittalsError\n{\n  /** Why. */\n  constructor(readonly id: string) { super(id); }\n  override readonly code = "SPREAD" as const;\n}',
      "class TypedError<T> extends base.ModuleError<T> implements Coded {\n  public readonly code: 'TYPED' = `TYPED`;\n}",
    ].join('\n');
    expect(errorCodesOf(source)).toEqual(['PLAIN', 'SPREAD', 'TYPED']);
  });

  it('reads error classes only, and never the code of the next class', () => {
    const source = [
      'export abstract class ModuleError extends Error {\n  abstract readonly code: string;\n}',
      "class Registry extends Map<string, string> { readonly code = 'NOT_AN_ERROR'; }",
      "class RealError extends ModuleError { readonly code = 'REAL'; }",
    ].join('\n');
    expect(errorCodesOf(source)).toEqual(['REAL']);
  });
});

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
