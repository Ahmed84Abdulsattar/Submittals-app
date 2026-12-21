import { expect } from 'vitest';
import type { LogType, PrismaClient, RegisterFilterParams, RegisterRowRecord } from '../../src/database';
import { createProject, createRow, createSourceFile } from '../db/factories';

/**
 * Register index fixtures (ADR-0029): real submittal rows (the index rows reference them) with hand-made index values.
 * The values are not derived here: these tests check that SQL stores and compares what it is given.
 */
export function indexRecord(id: string, projectId: string, values: Partial<RegisterRowRecord> = {}): RegisterRowRecord {
  return {
    id, projectId, logType: 'SD', removed: false, retired: false, revisionState: 'L', status: null, statusSort: null,
    submittalRefSort: 'ref', refKey: 'REF', rev: 0, disciplineSort: null, categorySort: null, groupSort: null,
    subcontractorSort: null, disciplineKey: '', categoryKey: '', groupKey: '', subcontractorKeys: [], location1Key: null,
    location2Key: null, location3Key: null, rangeDate: null, plannedSubmissionDate: null, dateSubmitted: null,
    dateReturned: null, dueDate: null, daysUnderReview: null, submissionDelayDays: null, overdueDays: 0,
    overdueAgeDays: null, lateVsPlan: false, rejectedTwice: false, lookAhead: [], searchValues: [],
    contentHash: `h-${id}`, ...values,
  };
}

/** Every filter off, the latest revisions of these projects. */
export const noFilter = (projectIds: readonly string[]): RegisterFilterParams => ({
  projectIds, logTypes: [], includeRemoved: false, includeRetired: false, revisionStates: ['L'], statuses: [],
  disciplineKeys: [], groupKeys: [], categoryKeys: [], subcontractorKeys: [], location1Keys: [], location2Keys: [],
  location3Keys: [], from: null, to: null, overdueFrom: null, overdueTo: null, lateVsPlan: false, rejectedTwice: false,
  lookAhead: null, q: null,
});

/** A project with one log of `count` submittal rows (refs R-1..R-n, rev 0); returns the project and the row ids. */
export async function projectWithRows(
  prisma: PrismaClient,
  count: number,
  logType: LogType = 'SD',
): Promise<{ projectId: string; rowIds: string[] }> {
  const project = await createProject(prisma);
  const file = await createSourceFile(prisma, project.id, logType);
  const base = { projectId: project.id, sourceFileId: file.id, logType };
  const rowIds: string[] = [];
  for (let n = 1; n <= count; n += 1) rowIds.push((await createRow(prisma, base, { ref: `R-${n}` })).id);
  return { projectId: project.id, rowIds };
}

/** Code point order of two strings: COLLATE "C" on UTF-8 (JavaScript's `<` compares UTF-16 code units instead). */
export function codePointCompare(a: string, b: string): number {
  const x = [...a].map((c) => c.codePointAt(0) ?? 0);
  const y = [...b].map((c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0);
  return x.length - y.length;
}

/** The n-th item; fails the test when there is none. */
export function nth<T>(list: readonly T[], n: number): T {
  const item = list[n];
  if (item === undefined) return expect.fail(`no item ${n} in a list of ${list.length}`);
  return item;
}
