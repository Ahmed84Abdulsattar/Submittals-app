import { DOMAIN_ERROR_PROBLEM, type ProblemCode, type ProblemDetails } from '@innovo/contracts';
import type { DomainError } from '@innovo/domain';

/** A value of a rule: fixed, or read from the error (its field, its reason, its wait). */
type Of<T> = T | ((error: DomainError) => T);

/** How one domain error `code` is answered over HTTP. */
export interface DomainProblemRule {
  /** The problem code; its HTTP status comes from the contracts' PROBLEM_STATUS. */
  readonly problem: ProblemCode;
  /** The input the rule points at (FieldProblem.path); the request as a whole ('') when left out. */
  readonly field?: Of<string>;
  /** The rule id the body names when it is more precise than the error's code (e.g. why a file was refused). */
  readonly rule?: Of<string>;
  /** Seconds the client waits before it asks again: sent as Retry-After. */
  readonly retryAfterSeconds?: Of<number>;
  /** Further members of the body (e.g. the password rules a new password missed). */
  readonly extend?: (error: DomainError) => Partial<ProblemDetails>;
}

/** A module's domain error codes and how each is answered. A bare problem code is `{ problem }`. */
export type DomainProblemTable = Readonly<Record<string, ProblemCode | DomainProblemRule>>;

/** The module tables the composition root hands to the shared HTTP layer. */
export const DOMAIN_PROBLEM_TABLES = Symbol('DOMAIN_PROBLEM_TABLES');

/** A domain error no table lists broke a rule of the request: 400. */
const UNLISTED: DomainProblemRule = { problem: 'VALIDATION_FAILED' };

const ruleOf = (entry: ProblemCode | DomainProblemRule): DomainProblemRule =>
  typeof entry === 'string' ? { problem: entry } : entry;

export const valueOf = <T>(value: Of<T> | undefined, error: DomainError): T | undefined =>
  typeof value === 'function' ? (value as (error: DomainError) => T)(error) : value;

/**
 * Every domain error code the API answers, in one lookup: the errors of packages/domain (the contracts'
 * DOMAIN_ERROR_PROBLEM) plus one table per module. A code two modules list is a wiring mistake and stops the start.
 */
export class DomainProblems {
  private readonly rules = new Map<string, DomainProblemRule>();

  constructor(tables: readonly DomainProblemTable[] = []) {
    for (const [code, entry] of Object.entries(DOMAIN_ERROR_PROBLEM)) this.rules.set(code, ruleOf(entry));
    const listed = new Set<string>();
    for (const table of tables) {
      for (const [code, entry] of Object.entries(table)) {
        if (listed.has(code)) throw new TypeError(`Domain error code ${code} is in two problem tables.`);
        listed.add(code);
        this.rules.set(code, ruleOf(entry));
      }
    }
  }

  /** How `code` is answered; an unlisted code is a 400. */
  ruleFor(code: string): DomainProblemRule {
    return this.rules.get(code) ?? UNLISTED;
  }
}
