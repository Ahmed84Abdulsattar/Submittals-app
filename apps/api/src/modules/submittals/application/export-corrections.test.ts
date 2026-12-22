import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { ExportAudit } from './export-audit';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';
import { testSettings } from '../domain/rows.fixture';
import { ExportCorrections } from './list-corrections';
import type { CorrectionRepository, ProjectSettingsReader } from './ports';

const corrections = { list: () => Promise.resolve({ items: [], total: 0 }) } as unknown as CorrectionRepository;
const project = { id: 'p1', code: 'i128', name: 'Tower', settings: testSettings() };
const projects: ProjectSettingsReader = { get: () => Promise.resolve(project), getMany: () => Promise.resolve([project]) };

describe('ExportCorrections', () => {
  it('audits every produced file with the project, log, period and file name', async () => {
    const trail = new RecordingAuditTrail();
    const clock = new FixedClock(new Date('2026-12-18T08:00:00Z'));
    const exporter = new ExportCorrections(corrections, projects, clock, { businessTimeZone: 'Asia/Dubai' }, new ExportAudit(trail));
    const whole = await exporter.execute('p1', { logType: 'MS' });
    const month = await exporter.execute('p1', { fromMonth: '2026-11', toMonth: '2026-11' });
    expect([whole.fileName, month.fileName]).toEqual(['i128-MS-corrections-all.xlsx', 'i128-corrections-2026-11.xlsx']);
    expect(trail.entries.map((entry) => [entry.action, entry.projectId, entry.after])).toEqual([
      ['export.created', 'p1', { kind: 'corrections', format: 'xlsx', logType: 'MS', period: 'all', fileName: whole.fileName }],
      ['export.created', 'p1', { kind: 'corrections', format: 'xlsx', logType: null, period: '2026-11', fileName: month.fileName }],
    ]);
  });
});
