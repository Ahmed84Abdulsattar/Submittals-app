import 'reflect-metadata';
import { checkPassword } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { RandomPasswordGenerator } from './security-adapters';

describe('RandomPasswordGenerator (D61)', () => {
  it('always gives a temporary password that meets the password rule: 1000 runs', () => {
    const generator = new RandomPasswordGenerator();
    const email = 'new.engineer@innovogroup.com';
    const seen = new Set<string>();
    for (let run = 0; run < 1000; run += 1) {
      const password = generator.generate(email);
      expect(password).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[2-9]/);
      expect(password).toMatch(/[!@#$%^&*\-_=+]/);
      expect(checkPassword(password, { email })).toEqual([]);
      seen.add(password);
    }
    expect(seen.size).toBe(1000);
  });
});
