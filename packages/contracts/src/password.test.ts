import { randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_RULE_IDS,
  PASSWORD_RULES,
  TEMPORARY_PASSWORD_LENGTH,
  checkPassword,
  generateTemporaryPassword,
  passwordNeedsMessage,
  strongPasswordSchema,
} from './password';
import { ProblemDetailsSchema } from './problem';

const EMAIL = 'sara.haddad@innovogroup.com';

describe('password rule (D61)', () => {
  it('has one label per rule, in rule order', () => {
    expect(PASSWORD_RULES.map((r) => r.id)).toEqual([...PASSWORD_RULE_IDS]);
    expect(PASSWORD_RULES[0]?.label).toBe('At least 12 characters');
  });

  it('accepts a strong password', () => {
    for (const ok of [
      'Strong-Lantern-2026#',
      'A-fine-password-123',
      'Demo-Amira-2026!',
      'river stone 9 kettle?',
    ]) {
      expect(checkPassword(ok, { email: EMAIL })).toEqual([]);
    }
  });

  it('names each missing character class and the length', () => {
    expect(checkPassword('abcdefgh')).toEqual(['length', 'digit', 'special', 'notCommon']);
    expect(checkPassword('lantern-river-boat')).toEqual(['digit']);
    expect(checkPassword('lantern2river9boat')).toEqual(['special']);
    expect(checkPassword('8642-9753-1357')).toEqual(['letter']);
    expect(checkPassword('Lant-2026!')).toEqual(['length']);
  });

  it('counts any printable non-alphanumeric character as special, a space does not', () => {
    for (const ch of ['$', '_', '-', '*', '@', '!', '#', '%', '&', '.', '?', '+', '=', '~', '§']) {
      expect(checkPassword(`Lantern2026river${ch}`)).toEqual([]);
    }
    expect(checkPassword('Lantern 2026 river')).toEqual(['special']);
  });

  it('refuses common passwords and their decorated forms, case-insensitively', () => {
    for (const weak of [
      'Password123!',
      'P@ssw0rd2026!',
      'Innovo2026!!!',
      'innovo@2026#1',
      'WELCOME@2026!',
      'Qwerty123!@#',
      '2026Innovo!!',
      'iloveyou123!',
      'Aa1!Aa1!Aa1!',
      '1q2w3e4r5t6y!',
    ]) {
      expect(checkPassword(weak), weak).toContain('notCommon');
    }
  });

  it('refuses the e-mail name and its parts of 3+ characters', () => {
    expect(checkPassword('Sara.Haddad-2026', { email: EMAIL })).toContain('notEmailName');
    expect(checkPassword('Lantern-HADDAD-9', { email: EMAIL })).toEqual(['notEmailName']);
    expect(checkPassword('Lantern-Tm-2026!', { email: 'tm@innovogroup.com' })).toEqual([]);
    expect(checkPassword('Demo-Viewer-2026!', { email: 'viewer@innovogroup.com' })).toEqual([
      'notEmailName',
    ]);
  });

  it('refuses the current password', () => {
    expect(
      checkPassword('Strong-Lantern-2026#', { currentPassword: 'Strong-Lantern-2026#' }),
    ).toEqual(['notCurrent']);
    expect(checkPassword('Strong-Lantern-2026#', { currentPassword: 'other' })).toEqual([]);
  });

  it('states the unmet rules in one sentence', () => {
    expect(passwordNeedsMessage(['length', 'digit', 'special'])).toBe(
      'The password needs: at least 12 characters, a digit, a special character',
    );
    expect(passwordNeedsMessage(['notCommon'])).toBe('The password needs: not a common password');
  });

  it('gives a Zod refinement for form fields', () => {
    const schema = strongPasswordSchema({ email: EMAIL, currentPassword: 'Old-Lantern-2026#' });
    expect(schema.safeParse('Strong-Lantern-2026#').success).toBe(true);
    const weak = schema.safeParse('abcdefgh');
    expect(weak.success).toBe(false);
    expect(weak.error?.issues[0]?.message).toBe(
      'The password needs: at least 12 characters, a digit, a special character, not a common password',
    );
    expect(schema.safeParse(`${'Lantern-2026#'.repeat(16)}`).success).toBe(false);
  });

  it('describes a PASSWORD_TOO_WEAK problem with its failed rules', () => {
    const body = {
      type: 'about:blank',
      title: 't',
      status: 422,
      code: 'PASSWORD_TOO_WEAK',
      failedRules: ['digit'],
    };
    expect(ProblemDetailsSchema.safeParse(body).success).toBe(true);
    expect(ProblemDetailsSchema.safeParse({ ...body, failedRules: ['nope'] }).success).toBe(false);
  });
});

describe('temporary passwords (D61)', () => {
  it('always meet the rule: 1000 runs', () => {
    for (let run = 0; run < 1000; run += 1) {
      const password = generateTemporaryPassword(randomInt, 'new.engineer@innovogroup.com');
      expect(password).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
      expect(password).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
      expect(checkPassword(password, { email: 'new.engineer@innovogroup.com' })).toEqual([]);
    }
  });

  it('draws again when a draw fails the rule', () => {
    // The whole first draw (20 picks + 19 swaps) takes index 0: "aA2!aaaa..." has too few distinct characters.
    const firstDraw = TEMPORARY_PASSWORD_LENGTH * 2 - 1;
    let calls = 0;
    const random = (max: number): number => (++calls <= firstDraw ? 0 : randomInt(max));
    expect(checkPassword(generateTemporaryPassword(random))).toEqual([]);
    expect(calls).toBeGreaterThan(firstDraw);
  });
});
