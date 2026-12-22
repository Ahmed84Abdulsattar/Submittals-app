import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';
import { FixedClock } from '../../../platform/clock';
import type { ProjectMemberships } from '../../identity';
import { InvalidProjectCodeError } from '../domain';
import type {
  ImportedProjectData,
  NewProject,
  ProjectHeader,
  ProjectImportStore,
  ProjectRepository,
} from './ports';
import { ProjectRegistryService } from './project-registry';

function build() {
  const rows: ProjectHeader[] = [];
  const trail = new RecordingAuditTrail();
  const audit = trail.entries;
  const row = (code: string, name: string, status: 'ACTIVE'): ProjectHeader => {
    const r: ProjectHeader = {
      id: `p${rows.length + 1}`, code, name, client: null, consultant: null, mainContractor: null,
      reviewDaysRev0: 14, reviewDaysResubmission: 14, status, rejectionTarget: 0.1, excelAgeWarningDays: 7, lastSyncedAt: null,
    };
    rows.push(r);
    return r;
  };
  const projects = {
    findById: async (id: string) => rows.find((r) => r.id === id) ?? null,
    findByCode: async (c: string) => rows.find((r) => r.code.toLowerCase() === c.toLowerCase()) ?? null,
    create: async (p: NewProject) => row(p.code, p.name, 'ACTIVE'),
  } as unknown as ProjectRepository;
  const store = {
    register: async (code: string, _at: Date, d: ImportedProjectData) => {
      const existing = await projects.findByCode(code);
      if (existing !== null) return { project: existing, created: false };
      return { project: row(code, d.header?.name ?? code, 'ACTIVE'), created: true };
    },
  } as unknown as ProjectImportStore;
  const service = new ProjectRegistryService(
    projects, store, {} as ProjectMemberships,
    trail, new ImmediateUnitOfWork(),
    new FixedClock(new Date('2026-11-18T08:00:00Z')),
  );
  return { service, audit };
}

describe('registerFromFile', () => {
  const file = (code: string) => ({ code, header: null, lists: null, templateVersion: null });

  it('a SharePoint file makes one ACTIVE project per code, audited once without an actor', async () => {
    const { service, audit } = build();
    const first = await service.registerFromFile(file('i130'));
    expect(first).toMatchObject({ code: 'i130', status: 'ACTIVE' });
    expect((await service.registerFromFile(file('I130'))).id).toBe(first.id);
    expect(audit).toMatchObject([{ action: 'project.created', actorId: null, projectId: first.id, after: { status: 'ACTIVE' } }]);
  });
});

describe('ensureProjectFromFile', () => {
  it('an admin creates an ACTIVE project and it is audited', async () => {
    const { service, audit } = build();
    const out = await service.ensureProjectFromFile({ code: 'i121', actor: { id: 'a', role: 'ADMIN' } });
    expect(out).toMatchObject({ created: true, project: { code: 'i121', status: 'ACTIVE' } });
    expect(audit).toEqual([expect.objectContaining({ action: 'project.created', after: expect.objectContaining({ reason: 'created from uploaded file', name: 'i121' }) })]);
  });

  it('never creates a PENDING project: there is no approval step (product owner, 18 Dec 2026)', async () => {
    const { service, audit } = build();
    const out = await service.ensureProjectFromFile({ code: 'i122', name: 'Tower', actor: { id: 'e', role: 'ENGINEER' } });
    expect(out.project.status).toBe('ACTIVE');
    expect(audit).toHaveLength(1);
  });

  it('refuses the placeholder and returns an existing project case-insensitively', async () => {
    const { service } = build();
    await expect(service.ensureProjectFromFile({ code: 'iXXX', actor: { id: 'a', role: 'ADMIN' } })).rejects.toBeInstanceOf(InvalidProjectCodeError);
    await service.ensureProjectFromFile({ code: 'i121', actor: { id: 'a', role: 'ADMIN' } });
    const again = await service.ensureProjectFromFile({ code: ' I121 ', actor: { id: 'e', role: 'ENGINEER' } });
    expect(again).toMatchObject({ created: false, project: { code: 'i121', status: 'ACTIVE' } });
  });

  it('trims quote marks from code and name', async () => {
    const { service } = build();
    const out = await service.ensureProjectFromFile({ code: '"i121"', name: '“Marina”', actor: { id: 'a', role: 'ADMIN' } });
    expect(out.project.code).toBe('i121');
  });
});
