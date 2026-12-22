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
      // The business day and its zone: the web counts "today" the way the server does.
      expect(config.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(config.businessTimeZone).not.toBe('');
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
  });
}
