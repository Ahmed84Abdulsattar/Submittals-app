import { z } from 'zod';

type RawIssue = Parameters<NonNullable<ReturnType<typeof z.config>['customError']>>[0];

const REQUIRED = 'This field is required.';
const characters = (n: number | bigint) => `${n} character${Number(n) === 1 ? '' : 's'}`;

function tooSmall({ origin, minimum, inclusive }: Extract<RawIssue, { code: 'too_small' }>): string | undefined {
  if (origin === 'string') return Number(minimum) <= 1 ? REQUIRED : `Write at least ${characters(minimum)}.`;
  if (origin === 'array') return `Choose at least ${minimum}.`;
  if (origin === 'number' || origin === 'int') return inclusive === false ? `Enter a number above ${minimum}.` : `Enter ${minimum} or more.`;
  return undefined;
}

function tooBig({ origin, maximum, inclusive }: Extract<RawIssue, { code: 'too_big' }>): string | undefined {
  if (origin === 'string') return `Use at most ${characters(maximum)}.`;
  if (origin === 'array') return `Choose at most ${maximum}.`;
  if (origin === 'number' || origin === 'int') return inclusive === false ? `Enter a number below ${maximum}.` : `Enter ${maximum} or less.`;
  return undefined;
}

/**
 * Plain words for the problems a person can cause in a form. A message written in a schema comes first; a problem not
 * listed here (a wrong type in a request, an unknown option) keeps Zod's own text, which is for developers.
 */
export function plainMessage(issue: RawIssue): string | undefined {
  if (issue.code === 'too_small') return tooSmall(issue);
  if (issue.code === 'too_big') return tooBig(issue);
  if (issue.code === 'invalid_format' && issue.format === 'email') return 'Enter a valid e-mail address.';
  if (issue.code !== 'invalid_type') return undefined;
  if (issue.input === undefined || issue.input === null) return REQUIRED;
  if (issue.expected === 'int') return 'Enter a whole number.';
  return issue.expected === 'number' ? 'Enter a number.' : undefined;
}

// Set where the schemas are, so the forms, the mock API and the API all speak the same words.
z.config({ customError: plainMessage });
