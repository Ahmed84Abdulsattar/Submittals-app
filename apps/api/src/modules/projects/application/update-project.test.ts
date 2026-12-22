import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';
import { FixedClock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain';
import type { ProjectHeader, ProjectPatch, ProjectRepository } from './ports';
import { UpdateProject } from './admin-project-use-cases';
import type { ProjectAssembler } from './project-assembler';

const base: ProjectHeader = {
  id: 'p1', code: 'i121', name: '"i121"', client: null, consultant: null, mainContractor: null,
  reviewDaysRev0: 14, reviewDaysResubmission: 7, status: 'ACTIVE', rejectionTarget: 0.1, excelAgeWarningDays: 7, lastSyncedAt: null,
};

function build(status: ProjectHeader['status'] = 'ACTIVE') {
  let row: ProjectHeader = { ...base, status };
  const trail = new RecordingAuditTrail();
  const audit = trail.entries;
  const projects = {
    findById: async (id: string) => (id === row.id ? row : null),
    update: async (_id: string, patch: ProjectPatch) => void (row = { ...row, ...patch }),
  } as unknown as ProjectRepository;
  const useCase = new UpdateProject(
    projects,
    { build: async (h: ProjectHeader) => h } as unknown as ProjectAssembler,
    trail,
    new ImmediateUnitOfWork(),
    new FixedClock(new Date('2026-11-19T08:00:00Z')),
  );
  return { useCase, audit };
}

describe('UpdateProject', () => {
  it('trims quotes from the name and audits only what changed', async () => {
    const { useCase, audit } = build();
    const out = (await useCase.execute('p1', { name: '"i121"', reviewDaysRev0: 14, rejectionTarget: 0.2 }, 'a')) as unknown as ProjectHeader;
    expect(out.name).toBe('i121');
    expect(out.rejectionTarget).toBe(0.2);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe('project.updated');
    expect(audit[0]?.after).toMatchObject({ name: 'i121', rejectionTarget: 0.2 });
    expect(audit[0]?.after).not.toHaveProperty('reviewDaysRev0');
  });

  it('changes the days after which the Excel is old, as the other settings', async () => {
    const { useCase, audit } = build();
    const out = (await useCase.execute('p1', { excelAgeWarningDays: 14 }, 'a')) as unknown as ProjectHeader;
    expect(out.excelAgeWarningDays).toBe(14);
    expect(audit[0]?.after).toMatchObject({ excelAgeWarningDays: 14 });
  });

  it('archives and unarchives with their own audit action', async () => {
    const { useCase, audit } = build();
    expect(((await useCase.execute('p1', { status: 'ARCHIVED' }, 'a')) as unknown as ProjectHeader).status).toBe('ARCHIVED');
    await useCase.execute('p1', { status: 'ACTIVE' }, 'a');
    expect(audit.map((e) => e.action)).toEqual(['project.archived', 'project.unarchived']);
  });

  it('lets a project left PENDING from before become ACTIVE (nothing becomes PENDING: the contract only takes ACTIVE | ARCHIVED) and refuses unknown projects', async () => {
    expect(((await build('PENDING').useCase.execute('p1', { status: 'ACTIVE' }, 'a')) as unknown as ProjectHeader).status).toBe('ACTIVE');
    await expect(build().useCase.execute('nope', { name: 'x' }, 'a')).rejects.toThrow(ProjectNotFoundError);
  });

  it('writes nothing when nothing changes', async () => {
    const { useCase, audit } = build();
    await useCase.execute('p1', { reviewDaysRev0: 14 }, 'a');
    expect(audit).toHaveLength(0);
  });
});
