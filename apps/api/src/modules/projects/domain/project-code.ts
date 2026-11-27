import { PROJECT_CODE_MAX_LENGTH, newProjectCodeProblem, normalizeProjectCode } from '@innovo/domain';
import { InvalidProjectCodeError, type InvalidProjectCodeReason } from './errors';

const MESSAGES: Readonly<Record<InvalidProjectCodeReason, string>> = {
  BLANK: 'The project code is required.',
  TOO_LONG: `The project code is longer than ${PROJECT_CODE_MAX_LENGTH} characters.`,
  FORMAT: 'The project code may contain letters, digits, . - _ only.',
  PLACEHOLDER: 'This is the template placeholder, not a project code.',
};

/** Trims and drops surrounding quote marks (straight or curly), e.g. a cell saved as `"i121"`. */
export function stripSurroundingQuotes(text: string): string {
  return text.trim().replace(/^["'\u2018\u2019\u201C\u201D]+|["'\u2018\u2019\u201C\u201D]+$/g, '').trim();
}

/** A code an admin may register (the shared C4 rules). Returns the stored form; throws a typed error otherwise. */
export function validateProjectCode(code: string): string {
  const cleaned = stripSurroundingQuotes(code);
  const problem = newProjectCodeProblem(cleaned);
  if (problem !== null) throw new InvalidProjectCodeError(problem, MESSAGES[problem]);
  return normalizeProjectCode(cleaned);
}
