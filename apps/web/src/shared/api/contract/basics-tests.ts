import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

/** Health, configuration, who the caller is, and the role permissions the UI relies on. */
export function describeBasics(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;

  describe('health, configuration and identity', () => {
    it('answers the health check', async () => {
      expect(await viewer.health()).toEqual({ status: 'ok' });
    });

    it('exposes the app configuration, including the correctable fields', async () => {
      const config = await viewer.getAppConfig();
      expect(typeof config.allowLogEdits).toBe('boolean');
      expect(typeof config.sharepointConfigured).toBe('boolean');
      expect(config.correctableFields.SD).toContain('location2');
      expect(config.correctableFields.MS).toContain('materialItem');
    });

    it('tells each caller who they are and what they may do', async () => {
      const [a, t, e, v] = await Promise.all([
        admin.getMe(),
        tm.getMe(),
        engineer.getMe(),
        viewer.getMe(),
      ]);
      expect([a.role, t.role, e.role, v.role]).toEqual([
        'ADMIN',
        'TECHNICAL_MANAGER',
        'ENGINEER',
        'VIEWER',
      ]);
      expect(t.permissions).toContain('submittal:correct');
      expect(a.permissions).not.toContain('submittal:correct');
      expect(a.permissions).toEqual(
        expect.arrayContaining([
          'snapshot:close',
          'snapshot:reclose',
          'legacy:import',
          'legacy:switch',
          'sync:manage',
        ]),
      );
      for (const other of [t, e, v]) expect(other.permissions).not.toContain('snapshot:close');
      expect(v.permissions).not.toContain('sync:run');
    });

    it('lists users for assignment to admins only', async () => {
      expect((await admin.listUsers()).items.length).toBeGreaterThan(3);
      await expectProblem(engineer.listUsers(), 403, 'FORBIDDEN');
    });

    it('serves the mapping profiles, legacy ones narrowed by kind', async () => {
      const unified = (await viewer.listMappingProfiles({ kind: 'UNIFIED' })).items;
      expect(unified.map((p) => p.logType).sort()).toEqual(['AB', 'MS', 'SD']);
      expect(unified[0]).toMatchObject({ headerRow: 9, firstDataRow: 10, kind: 'UNIFIED' });
      expect(unified[0]?.projectCells).toMatchObject({ code: 'C4' });
      const legacy = (await viewer.listMappingProfiles({ kind: 'LEGACY' })).items;
      expect(legacy.length).toBeGreaterThan(10);
      expect(legacy.every((p) => p.projectCode !== null)).toBe(true);
    });
  });
}
