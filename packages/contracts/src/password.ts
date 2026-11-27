import { z } from 'zod';
import { COMMON_PASSWORDS } from './password-common';

/**
 * The password rule (D61): every password a user sets (change-password; the API and the mock answer 422
 * PASSWORD_TOO_WEAK with `failedRules`) and every generated temporary password meets it. One rule for the API, the mock
 * and the web checklist; pure, so it runs in the browser too.
 */

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

export const PASSWORD_RULE_IDS = [
  'length',
  'letter',
  'digit',
  'special',
  'notCommon',
  'notEmailName',
  'notCurrent',
] as const;
export const PasswordRuleIdSchema = z.enum(PASSWORD_RULE_IDS);
export type PasswordRuleId = z.infer<typeof PasswordRuleIdSchema>;

/** The rules in checklist order, with the English label the web shows. */
export const PASSWORD_RULES: readonly { readonly id: PasswordRuleId; readonly label: string }[] = [
  { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters` },
  { id: 'letter', label: 'A letter' },
  { id: 'digit', label: 'A digit' },
  { id: 'special', label: 'A special character' },
  { id: 'notCommon', label: 'Not a common password' },
  { id: 'notEmailName', label: 'Not your e-mail name' },
  { id: 'notCurrent', label: 'Different from your current password' },
];

export interface PasswordContext {
  /** The account's e-mail: its local part (and each part of it of 3+ characters) must not appear in the password. */
  readonly email?: string;
  /** The current password: the new one must differ. */
  readonly currentPassword?: string;
}

const LETTER = /\p{L}/u;
const DIGIT = /\p{Nd}/u;
/** Any printable character that is not a letter, a digit or a space ($ _ - * @ ! # % & . ? + = ...). */
const SPECIAL = /[^\p{L}\p{N}\p{Z}\p{C}\s]/u;
const LOOK_ALIKES: Readonly<Record<string, string>> = {
  '@': 'a',
  '4': 'a',
  '8': 'b',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  $: 's',
  '5': 's',
  '7': 't',
};
const MIN_DISTINCT_CHARACTERS = 5;

const lettersOnly = (text: string): string => text.replace(/[^a-z]/g, '');
const readLookAlikes = (text: string): string =>
  Array.from(text, (ch) => LOOK_ALIKES[ch] ?? ch).join('');

/** `P@ssw0rd2026!` -> `password`: digits and symbols around the word dropped, look-alikes read as letters. */
function wordPart(lower: string): string {
  const trimmed = lower.replace(/^[^a-z@$]+/, '').replace(/[^a-z]+$/, '');
  return lettersOnly(readLookAlikes(trimmed));
}

function isCommon(password: string): boolean {
  const lower = password.toLowerCase();
  if (new Set(lower).size < MIN_DISTINCT_CHARACTERS) return true;
  return [lower, lettersOnly(lower), wordPart(lower)].some((candidate) =>
    COMMON_PASSWORDS.has(candidate),
  );
}

/** The e-mail's local part and its parts split at `. _ - +`, those of 3+ characters. */
function emailNames(email: string): string[] {
  const local = (email.split('@')[0] ?? '').trim().toLowerCase();
  return [local, ...local.split(/[^\p{L}\p{N}]+/u)].filter((name) => name.length >= 3);
}

const containsEmailName = (password: string, email: string): boolean => {
  const lower = password.toLowerCase();
  return emailNames(email).some((name) => lower.includes(name));
};

const RULE_CHECKS: Readonly<Record<PasswordRuleId, (p: string, c: PasswordContext) => boolean>> = {
  length: (p) => Array.from(p).length >= MIN_PASSWORD_LENGTH,
  letter: (p) => LETTER.test(p),
  digit: (p) => DIGIT.test(p),
  special: (p) => SPECIAL.test(p),
  notCommon: (p) => !isCommon(p),
  notEmailName: (p, c) => c.email === undefined || !containsEmailName(p, c.email),
  notCurrent: (p, c) => c.currentPassword === undefined || p !== c.currentPassword,
};

/** The ids of the rules the password fails, in checklist order; empty when it is strong enough. */
export function checkPassword(password: string, context: PasswordContext = {}): PasswordRuleId[] {
  return PASSWORD_RULE_IDS.filter((id) => !RULE_CHECKS[id](password, context));
}

/** "The password needs: at least 12 characters, a digit": the sentence shown for a refused password. */
export function passwordNeedsMessage(failed: readonly PasswordRuleId[]): string {
  const labels = PASSWORD_RULES.filter((rule) => failed.includes(rule.id)).map(
    (rule) => rule.label.charAt(0).toLowerCase() + rule.label.slice(1),
  );
  return `The password needs: ${labels.join(', ')}`;
}

/** A new-password field that must meet the rule (web forms). The API checks the same rule and answers 422. */
export function strongPasswordSchema(context: PasswordContext = {}) {
  return z
    .string()
    .max(MAX_PASSWORD_LENGTH)
    .superRefine((password, ctx) => {
      const failed = checkPassword(password, context);
      if (failed.length > 0)
        ctx.addIssue({ code: 'custom', message: passwordNeedsMessage(failed) });
    });
}

/** Generated temporary passwords (ADR-0013: at least 16 characters), without look-alike characters (0/O, 1/l/I). */
export const TEMPORARY_PASSWORD_LENGTH = 20;
export const TEMPORARY_PASSWORD_ALPHABETS = [
  'abcdefghijkmnopqrstuvwxyz',
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  '23456789',
  '!@#$%^&*-_=+',
] as const;

/**
 * A temporary password that meets the rule: one character of each alphabet, the rest from all of them, shuffled.
 * `randomInt(n)` must be a cryptographically random integer in [0, n) (node:crypto `randomInt`, or Web Crypto).
 */
export function generateTemporaryPassword(
  randomInt: (max: number) => number,
  email?: string,
): string {
  const all = TEMPORARY_PASSWORD_ALPHABETS.join('');
  const pick = (alphabet: string): string => alphabet.charAt(randomInt(alphabet.length));
  for (;;) {
    const chars = TEMPORARY_PASSWORD_ALPHABETS.map(pick);
    while (chars.length < TEMPORARY_PASSWORD_LENGTH) chars.push(pick(all));
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j] ?? '', chars[i] ?? ''];
    }
    const password = chars.join('');
    if (checkPassword(password, email === undefined ? {} : { email }).length === 0) return password;
  }
}
