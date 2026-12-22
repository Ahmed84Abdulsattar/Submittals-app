import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';
import { FixedClock } from '../../../platform/clock';
import { InvalidProjectCodeError, ProjectCodeTakenError } from '../domain';
import type { NewProject, ProjectHeader, ProjectRepository } from './ports';
import type { ProjectAssembler } from './project-assembler';
import { CreateProject } from './project-use-cases';

class FakeProjects implements Partial<ProjectRepository> {
  readonly rows: ProjectHeader[] = [];
  findByCode = async (code: string) => this.rows.find((r) => r.code.toLowerCase() === code.trim().toLowerCase()) ?? null;
  create = async (p: NewProject, at: Date): Promise<ProjectHeader> => {
    const row: ProjectHeader = {
      id: `p${this.rows.length + 1}`, code: p.code, name: p.name, client: null, consultant: null, mainContractor: null,
      reviewDaysRev0: p.reviewDaysRev0, reviewDaysResubmission: p.reviewDaysResubmission, status: 'ACTIVE',
      rejectionTarget: p.rejectionTarget, excelAgeWarningDays: 7, lastSyncedAt: null,
    };
    void at;
    this.rows.push(row);
    return row;
  };
}

function build() {
  const projects = new FakeProjects();
  const trail = new RecordingAuditTrail();
  const audit = trail.entries;
  const assembler = { build: async (h: ProjectHeader) => h } as unknown as ProjectAssembler;
  const useCase = new CreateProject(
    projects as unknown as ProjectRepository,
    assembler,
    trail,
    new ImmediateUnitOfWork(),
    new FixedClock(new Date('2026-11-18T08:00:00Z')),
  );
  return { projects, audit, useCase };
}

describe('CreateProject', () => {
  it('creates an ACTIVE project with the defaults and audits the body', async () => {
    const { useCase, audit } = build();
    const project = await useCase.execute({ code: ' i200 ', name: 'Tower' }, 'admin');
    expect(project).toMatchObject({ code: 'i200', status: 'ACTIVE', reviewDaysRev0: 14, reviewDaysResubmission: 14, rejectionTarget: 0.1 });
    expect(audit).toEqual([expect.objectContaining({ action: 'project.created', actorId: 'admin', after: { code: ' i200 ', name: 'Tower' } })]);
  });

  it('refuses a duplicate whatever the case and the template placeholder', async () => {
    const { useCase } = build();
    await useCase.execute({ code: 'i200', name: 'A', reviewDaysRev0: 21 }, 'admin');
    await expect(useCase.execute({ code: 'I200', name: 'B' }, 'admin')).rejects.toBeInstanceOf(ProjectCodeTakenError);
    await expect(useCase.execute({ code: 'ixxx', name: 'B' }, 'admin')).rejects.toBeInstanceOf(InvalidProjectCodeError);
  });
});
