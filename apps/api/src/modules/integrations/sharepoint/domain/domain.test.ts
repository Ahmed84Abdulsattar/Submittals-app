import { describe, expect, it } from 'vitest';
import { pollCron } from './poll-schedule';
import { parseSourceRef, sharepointRef, uploadRef } from './source-ref';

describe('pollCron', () => {
  it('maps minutes to a cron expression', () => {
    expect(pollCron(5)).toBe('*/5 * * * *');
    expect(pollCron(1)).toBe('*/1 * * * *');
    expect(pollCron(59)).toBe('*/59 * * * *');
    expect(pollCron(60)).toBe('0 */1 * * *');
    expect(pollCron(180)).toBe('0 */3 * * *');
    expect(pollCron(1440)).toBe('0 0 * * *');
  });
});

describe('source references', () => {
  it('round-trips both kinds and rejects anything else', () => {
    expect(parseSourceRef(sharepointRef('01ABC'))).toEqual({ kind: 'sharepoint', itemId: '01ABC' });
    expect(parseSourceRef(uploadRef('k-1'))).toEqual({ kind: 'upload', key: 'k-1' });
    for (const bad of ['', 'sp:', 'x:1', 'nocolon', `sp:${'a'.repeat(301)}`]) {
      expect(() => parseSourceRef(bad)).toThrow();
    }
  });
});
