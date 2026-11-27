/**
 * Project Code rules (cell C4 of the unified templates, docs/05 §2; admin-created projects, ADR-0011 A3 review).
 * The ONE place for them: the importer (C4 checks), the projects module (admin creation, lookup by code) and the mock
 * API all use these functions.
 */

/** The template's placeholder code: "ixxx", "xxx", "iXXXX"... (a file warning on import; refused for admin creation). */
const PLACEHOLDER_PROJECT_CODE = /^i?x{2,}$/i;

/** The stored / displayed form of a Project Code: trimmed, case kept as entered. */
export const normalizeProjectCode = (code: string): string => code.trim();

/** The comparison key: codes are equal when their keys are equal (case-insensitive, trimmed). */
export const projectCodeKey = (code: string): string => normalizeProjectCode(code).toLowerCase();

/** Two codes name the same project (e.g. a file's C4 and a stored project code). */
export const sameProjectCode = (a: string, b: string): boolean =>
  projectCodeKey(a) === projectCodeKey(b);

/** True for the template placeholder ("ixxx", "XXX", ...), which is never a real project. */
export const isPlaceholderProjectCode = (code: string): boolean =>
  PLACEHOLDER_PROJECT_CODE.test(normalizeProjectCode(code));

/**
 * Format of a code an admin may register (POST /projects): letters, digits, dot, dash, underscore, no spaces. Imports
 * stay lenient: any non-blank C4 is accepted (the file is the master), so this applies to admin creation only.
 */
export const PROJECT_CODE_FORMAT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const PROJECT_CODE_MAX_LENGTH = 40;

export type NewProjectCodeProblem = 'BLANK' | 'TOO_LONG' | 'FORMAT' | 'PLACEHOLDER';

/** Why an admin may not register this code, or null when it is acceptable (uniqueness is checked by the caller). */
export const newProjectCodeProblem = (code: string): NewProjectCodeProblem | null => {
  const value = normalizeProjectCode(code);
  if (value === '') return 'BLANK';
  if (value.length > PROJECT_CODE_MAX_LENGTH) return 'TOO_LONG';
  if (!PROJECT_CODE_FORMAT.test(value)) return 'FORMAT';
  if (isPlaceholderProjectCode(value)) return 'PLACEHOLDER';
  return null;
};
