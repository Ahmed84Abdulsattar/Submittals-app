import { describe, expect, it } from 'vitest';
import { actorContext } from '../../../platform/actor-context';
import { ExportAudit } from './export-audit';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';

const FACT = {
  kind: 'register',
  format: 'xlsx',
  projectId: 'p1',
  logType: 'SD',
  period: '2026-09_to_2026-11',
  fileName: 'i128-SD-2026-09_to_2026-11.xlsx',
} as const;

describe('ExportAudit', () => {
  it('records export.created on the project with the signed-in user and what was exported', async () => {
    const trail = new RecordingAuditTrail();
    await actorContext.runAs({ kind: 'user', userId: 'u1', role: 'VIEWER' }, () => new ExportAudit(trail).record(FACT));
    expect(trail.entries).toEqual([
      {
        action: 'export.created',
        entityType: 'project',
        entityId: 'p1',
        projectId: 'p1',
        actorId: 'u1',
        after: { kind: 'register', format: 'xlsx', logType: 'SD', period: '2026-09_to_2026-11', fileName: FACT.fileName },
      },
    ]);
  });

  it('keeps no actor outside a signed-in request', async () => {
    const trail = new RecordingAuditTrail();
    await new ExportAudit(trail).record({ ...FACT, kind: 'month-report', format: 'pdf', logType: null, period: '2026-11' });
    expect(trail.entries[0]).toMatchObject({ actorId: null, after: { kind: 'month-report', logType: null } });
  });
});
