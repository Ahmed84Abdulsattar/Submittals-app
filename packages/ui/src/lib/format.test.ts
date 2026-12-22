import { afterEach, describe, expect, it } from 'vitest';
import {
  NO_RATE,
  formatAxisPercent,
  formatCount,
  formatCountOf,
  formatDate,
  formatDateTime,
  formatDays,
  formatDelta,
  formatFigure,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatPercentTrim,
  formatRate,
  formatRelative,
  formatShortDate,
  formatTimeZone,
  defaultTimeZone,
  setDefaultTimeZone,
} from './format';

const NBSP = ' ';
const MINUS = '−';

describe('format.ts (section 14.2)', () => {
  it('sets percent UK style with no space and one decimal', () => {
    expect(formatPercent(0.5634)).toBe('56.3%');
    expect(formatRate(0.625)).toBe('62.5%');
    expect(formatPercent(0.5, 0)).toBe('50%');
    expect(formatPercent(null)).toBe(NO_RATE);
    expect(formatPercent(Number.NaN)).toBe(NO_RATE);
  });
  it('sets a percent with up to one decimal and no forced zero', () => {
    expect(formatPercentTrim(0.1)).toBe('10%');
    expect(formatPercentTrim(0.6)).toBe('60%');
    expect(formatPercentTrim(0.9522)).toBe('95.2%');
    expect(formatPercentTrim(null)).toBe(NO_RATE);
  });
  it('sets axis ticks as whole percent', () => {
    expect(formatAxisPercent(25)).toBe('25%');
    expect(formatAxisPercent(0)).toBe('0%');
  });
  it('groups counts and uses the real minus', () => {
    expect(formatCount(1240)).toBe('1,240');
    expect(formatCount(-3)).toBe(`${MINUS}3`);
    expect(formatCountOf(71, 126)).toBe('71 of 126');
  });
  it('signs deltas', () => {
    expect(formatDelta(440)).toBe('+440');
    expect(formatDelta(-3)).toBe(`${MINUS}3`);
    expect(formatDelta(0)).toBe('0');
  });
  it('keeps the day unit on the number with a no-break space', () => {
    expect(formatDays(12)).toBe(`12${NBSP}d`);
  });
  it('never uses glyphs missing from the font subset', () => {
    const all = [
      formatDays(3),
      formatRelative('2026-10-19T00:00:00Z', new Date('2026-11-19T00:00:00Z')),
      formatDateTime('2026-10-19T09:00:00Z'),
    ].join('');
    expect(all).not.toMatch(new RegExp(`[${String.fromCharCode(0x2009, 0x202f, 0x2007, 0x2192)}]`));
  });
  it('formats dates and date-times with the middle dot', () => {
    expect(formatDate('2026-10-19T09:00:00Z')).toBe('19 Oct 2026');
    expect(formatShortDate('2026-05-25T09:00:00Z')).toBe('25 May');
    expect(formatDateTime('2026-10-19T09:00:00Z')).toBe('19 Oct 2026 · 09:00');
    expect(formatDateTime('2026-10-19T09:00:00Z', { timeZone: 'Asia/Dubai' })).toBe(
      '19 Oct 2026 · 13:00',
    );
    expect(formatTimeZone()).toBe('Times in UTC');
  });
  describe('with a default zone set (the app sets its business zone)', () => {
    afterEach(() => setDefaultTimeZone('UTC'));

    it('shows every moment in that zone and names it by its place', () => {
      setDefaultTimeZone('Asia/Dubai');
      expect(defaultTimeZone()).toBe('Asia/Dubai');
      expect(formatDateTime('2026-10-19T09:00:00Z')).toBe('19 Oct 2026 · 13:00');
      expect(formatDate('2026-10-19T22:00:00Z')).toBe('20 Oct 2026');
      expect(formatShortDate('2026-10-19T22:00:00Z')).toBe('20 Oct');
      expect(formatTimeZone()).toBe('Times in Dubai');
      expect(formatTimeZone('America/Argentina/Buenos_Aires')).toBe('Times in Buenos Aires');
    });

    it('keeps a zone named by the call', () => {
      setDefaultTimeZone('Asia/Dubai');
      expect(formatDateTime('2026-10-19T09:00:00Z', { timeZone: 'UTC' })).toBe('19 Oct 2026 · 09:00');
    });

    it('prints a date-only value as that same day in any zone', () => {
      setDefaultTimeZone('Asia/Dubai');
      expect(formatDate('2026-10-19')).toBe('19 Oct 2026');
      setDefaultTimeZone('America/Los_Angeles');
      expect(formatDate('2026-10-19')).toBe('19 Oct 2026');
      expect(formatShortDate('2026-10-19')).toBe('19 Oct');
    });

    it('ignores a zone the runtime does not know, so the label stays true', () => {
      setDefaultTimeZone('Mars/Olympus');
      expect(defaultTimeZone()).toBe('UTC');
      expect(formatTimeZone()).toBe('Times in UTC');
    });

    it('leaves calendar months alone', () => {
      setDefaultTimeZone('America/Los_Angeles');
      expect(formatMonth('2026-10')).toBe('October 2026');
      expect(formatMonthShort('2026-10')).toBe('Oct 26');
    });
  });
  it('writes September with three letters, midnight as 00 and a date-only value as that day', () => {
    expect(formatDate('2026-09-08')).toBe('8 Sep 2026');
    expect(formatShortDate('2026-09-08')).toBe('8 Sep');
    expect(formatDateTime('2026-09-01T00:05:00.000Z')).toBe('1 Sep 2026 · 00:05');
  });
  it('shows a text that is not a date as given instead of failing', () => {
    expect(formatDate('not a date')).toBe('not a date');
    expect(formatDateTime('')).toBe('');
  });
  it('formats calendar months', () => {
    expect(formatMonth('2026-10')).toBe('October 2026');
    expect(formatMonthShort('2026-09')).toBe('Sep 26');
  });
  it('formats relative time for lists', () => {
    const now = new Date('2026-11-20T12:00:00Z');
    expect(formatRelative('2026-11-20T11:59:40Z', now)).toBe('just now');
    expect(formatRelative('2026-11-20T11:55:00Z', now)).toBe(`5${NBSP}min ago`);
    expect(formatRelative('2026-11-20T09:00:00Z', now)).toBe(`3${NBSP}h ago`);
    expect(formatRelative('2026-10-20T12:00:00Z', now)).toBe(`31${NBSP}d ago`);
    expect(formatRelative('2026-11-22T12:00:00Z', now)).toBe(`in 2${NBSP}d`);
  });
  it('formats a Figure value the same way as the helpers', () => {
    expect(formatFigure(0.5634, 'percent')).toBe('56.3%');
    expect(formatFigure(1240, 'count')).toBe('1,240');
    expect(formatFigure(-3, 'delta')).toBe(`${MINUS}3`);
    expect(formatFigure(12.4, 'days')).toBe(`12${NBSP}d`);
    expect(formatFigure(null, 'count')).toBe(NO_RATE);
  });
});
