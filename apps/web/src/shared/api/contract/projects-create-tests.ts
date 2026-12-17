import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

/** POST /projects (admin): an ACTIVE project made by hand; the code is unique whatever the case. */
export function describeProjectCreate(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  const input = { code: 'Manual-01', name: 'Manual Project' };

  describe('project creation', () => {
    it('is for admins only', async () => {
      for (const client of [tm, engineer, viewer])
        await expectProblem(client.createProject(input), 403, 'FORBIDDEN');
    });

    it('creates an ACTIVE project with the defaults and lists it', async () => {
      const project = await admin.createProject(input);
      expect(project).toMatchObject({
        code: 'Manual-01',
        name: 'Manual Project',
        status: 'ACTIVE',
        reviewDaysRev0: 14,
        reviewDaysResubmission: 14,
        excelAge: { SD: null, MS: null, AB: null },
      });
      expect(project.settings.excelAgeWarningDays).toBe(7);
      expect((await admin.getProject(project.id)).code).toBe('Manual-01');
      expect((await admin.listProjects()).items.map((p) => p.id)).toContain(project.id);
    });

    it('takes explicit review days and rejection target', async () => {
      const project = await admin.createProject({
        code: 'Manual-02',
        name: 'Second',
        reviewDaysRev0: 21,
        reviewDaysResubmission: 7,
        rejectionTarget: 0.2,
      });
      expect(project).toMatchObject({ reviewDaysRev0: 21, reviewDaysResubmission: 7 });
      expect(project.settings.rejectionTarget).toBeCloseTo(0.2);
    });

    it('refuses a duplicate code, whatever the case (409 PROJECT_CODE_TAKEN)', async () => {
      await expectProblem(
        admin.createProject({ ...input, code: 'MANUAL-01' }),
        409,
        'PROJECT_CODE_TAKEN',
      );
    });

    it('refuses an invalid code or settings (400 VALIDATION_FAILED)', async () => {
      for (const bad of [
        { ...input, code: '' },
        { ...input, code: 'has space' },
        { ...input, name: '' },
        { ...input, reviewDaysRev0: 0 },
        { ...input, rejectionTarget: 1.5 },
      ])
        await expectProblem(admin.createProject(bad), 400, 'VALIDATION_FAILED');
    });
  });
}
