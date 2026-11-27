import { describe, expect, it } from 'vitest';
import {
  MonthAlreadyClosedError,
  MonthNotClosedError,
  MonthNotEndedError,
  NothingToCloseError,
  ProjectNotActiveError,
  RecloseReasonRequiredError,
} from '../errors';
import {
  listedMonths,
  monthStateOf,
  monthStatusOf,
  nextSnapshotVersion,
  planMonthClose,
  type MonthCloseRequest,
} from './month-close';

const today = '2026-11-04';

describe('month state', () => {
  it('is LIVE for the current month, then NOT_CLOSED until closed', () => {
    expect(monthStateOf('2026-11', today, false)).toBe('LIVE');
    expect(monthStateOf('2026-11', today, true)).toBe('LIVE');
    expect(monthStateOf('2026-10', today, false)).toBe('NOT_CLOSED');
    expect(monthStateOf('2026-10', today, true)).toBe('CLOSED');
  });

  it('is CLOSED only when every log type asked for is closed; latest version is the highest', () => {
    const both = ['SD', 'MS'] as const;
    expect(monthStatusOf('2026-10', today, both, { SD: 2 })).toEqual({
      month: '2026-10',
      state: 'NOT_CLOSED',
      latestVersion: 2,
    });
    expect(monthStatusOf('2026-10', today, both, { SD: 2, MS: 3 }).state).toBe('CLOSED');
    expect(monthStatusOf('2026-10', today, ['MS'], { SD: 2 })).toEqual({
      month: '2026-10',
      state: 'NOT_CLOSED',
      latestVersion: null,
    });
    expect(monthStatusOf('2026-10', today, [], {}).state).toBe('NOT_CLOSED');
  });

  it('lists the months from the earliest one seen up to the current month', () => {
    expect(listedMonths(['2026-09', '2026-08'], today)).toEqual([
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ]);
    expect(listedMonths([], today)).toEqual(['2026-11']);
    expect(listedMonths(['2027-01'], today)).toEqual(['2026-11']);
  });

  it('numbers versions from 1 and re-closes one above the latest', () => {
    expect(nextSnapshotVersion(null)).toBe(1);
    expect(nextSnapshotVersion(undefined)).toBe(1);
    expect(nextSnapshotVersion(3)).toBe(4);
  });
});

describe('planMonthClose', () => {
  const close: MonthCloseRequest = {
    projectStatus: 'ACTIVE',
    month: '2026-10',
    today,
    trigger: 'CLOSE',
    reason: null,
    available: ['SD', 'MS'],
    closed: {},
  };
  const reclose: MonthCloseRequest = {
    ...close,
    trigger: 'RECLOSE',
    reason: 'Late returns',
    closed: { SD: 1, MS: 2 },
  };

  it('closes every open log type as version 1', () => {
    expect(planMonthClose(close)).toEqual([
      { logType: 'SD', version: 1 },
      { logType: 'MS', version: 1 },
    ]);
    expect(planMonthClose({ ...close, closed: { SD: 1 } })).toEqual([
      { logType: 'MS', version: 1 },
    ]);
  });

  it('re-closes every log type one version above its latest', () => {
    expect(planMonthClose(reclose)).toEqual([
      { logType: 'SD', version: 2 },
      { logType: 'MS', version: 3 },
    ]);
    expect(planMonthClose({ ...reclose, logTypes: ['MS'] })).toEqual([
      { logType: 'MS', version: 3 },
    ]);
  });

  it('refuses a project that is not ACTIVE and a month that has not ended', () => {
    expect(() => planMonthClose({ ...close, projectStatus: 'PENDING' })).toThrow(
      ProjectNotActiveError,
    );
    expect(() => planMonthClose({ ...close, month: '2026-11' })).toThrow(MonthNotEndedError);
  });

  it('refuses a project without data and a re-close without a reason', () => {
    expect(() => planMonthClose({ ...close, available: [] })).toThrow(NothingToCloseError);
    expect(() => planMonthClose({ ...reclose, reason: '  ' })).toThrow(RecloseReasonRequiredError);
    expect(() => planMonthClose({ ...reclose, reason: null })).toThrow(RecloseReasonRequiredError);
  });

  it('refuses to close a closed month and to re-close one that was never closed', () => {
    expect(() => planMonthClose({ ...close, closed: { SD: 1, MS: 1 } })).toThrow(
      MonthAlreadyClosedError,
    );
    expect(() => planMonthClose({ ...close, logTypes: ['SD'], closed: { SD: 1 } })).toThrow(
      MonthAlreadyClosedError,
    );
    expect(() => planMonthClose({ ...reclose, closed: { SD: 1 } })).toThrow(MonthNotClosedError);
  });
});
