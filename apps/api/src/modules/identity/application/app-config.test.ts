import 'reflect-metadata';
import { AppConfigSchema } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { GetAppConfig } from './user-use-cases';

const settings = {
  allowedEmailDomain: 'innovogroup.com',
  sessionIdleMinutes: 30,
  allowLogEdits: true,
  sharepointConfigured: false,
};

const appConfigAt = (instant: string, businessTimeZone: string) =>
  new GetAppConfig(settings, new FixedClock(new Date(instant), businessTimeZone), { businessTimeZone }).execute();

describe('GetAppConfig', () => {
  it('gives the business day of the server clock, not the UTC date: late on the last day of a month is already the 1st', () => {
    const config = appConfigAt('2026-10-31T21:30:00Z', 'Asia/Dubai');
    expect(config.today).toBe('2026-11-01');
    expect(config.businessTimeZone).toBe('Asia/Dubai');
  });

  it('gives the same day as UTC in a UTC deployment', () => {
    expect(appConfigAt('2026-10-31T21:30:00Z', 'UTC').today).toBe('2026-10-31');
  });

  it('answers in the shape of the contract', () => {
    expect(() => AppConfigSchema.parse(appConfigAt('2026-12-21T08:00:00Z', 'Asia/Dubai'))).not.toThrow();
  });
});
