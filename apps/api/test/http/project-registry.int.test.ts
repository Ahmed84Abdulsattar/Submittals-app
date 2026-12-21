import type { ReferenceLists } from '@innovo/importer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PROJECT_CONFIG, ProjectRegistry, type ProjectConfigReader } from '../../src/modules/projects';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { seedReference } from './reference-seed';
import { startTestApp, type TestApp } from './test-app';

describe('project registry and config (what importing and submittals use)', () => {
  let db: TestDatabase;
  let testApp: TestApp;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(() => db.reset());

  const lists = (location: string): ReferenceLists => ({
    categories: [{ name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'STR' }],
    materialItems: [{ name: 'Cement', category: '1.04 Concrete Works' }],
    disciplines: [{ code: 'STR', name: 'Structural' }],
    locations: { location1: [location], location2: [], location3: [] },
    statuses: [{ code: 'A', description: 'Approved', nextAction: 'Proceed' }],
    latestSuperseded: [], yesNo: [], sustainability: [], levelCodes: [],
  });
  const header = { name: 'Tower One', code: 'i999', client: 'Acme', consultant: null, mainContractor: null, reviewDays: { rev0: 21, resubmission: 7 } };

  const uploaded = (code: string, withLists: ReferenceLists | null = null) =>
    ({ code, header, lists: withLists, templateVersion: 'unified-v1' });

  it('registers a Project Code from SharePoint as ACTIVE, once whatever the case, and leaves an archived one archived', async () => {
    const registry = asSystem(testApp.app.get(ProjectRegistry));
    const [a, b] = await Promise.all(['i998', 'I998'].map((code) => registry.registerFromFile(uploaded(code))));
    expect(a).toMatchObject({ status: 'ACTIVE' });
    expect(b?.id).toBe(a?.id);
    expect(await db.prisma.auditLog.count({ where: { action: 'project.created', actorId: null } })).toBe(1);
    expect(await db.prisma.project.findUniqueOrThrow({ where: { id: a?.id ?? '' } })).toMatchObject({ status: 'ACTIVE', approvedBy: null });
    await db.prisma.project.update({ where: { id: a?.id ?? '' }, data: { status: 'ARCHIVED' } });
    expect((await registry.registerFromFile(uploaded('i998'))).status).toBe('ARCHIVED');
  });

  it('registers an unknown Project Code once, whatever the case, ACTIVE with its own Lists (no approval step)', async () => {
    await seedReference(db.prisma);
    const registry = asSystem(testApp.app.get(ProjectRegistry));
    const first = await registry.registerFromFile(uploaded('i999', lists('Phase 1')));
    const again = await registry.registerFromFile({ ...uploaded('I999'), header: null, templateVersion: null });
    expect(first).toMatchObject({ code: 'i999', status: 'ACTIVE' });
    expect(again.id).toBe(first.id);
    expect(await registry.findByCode('I999')).toEqual(first);
    expect(await registry.findByCode('nope')).toBeNull();

    const config = await asSystem(testApp.app.get<ProjectConfigReader>(PROJECT_CONFIG)).getProjectConfig(first.id);
    expect(config).toMatchObject({ name: 'Tower One', status: 'ACTIVE' });
    expect(config?.settings).toMatchObject({ reviewDaysRev0: 21, reviewDaysResubmission: 7, rejectionTarget: 0.1 });
    expect(config?.settings.statusCodes.map((s) => s.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
    // The file's Default Discipline STR is stored as the canonical STU of the template set (D48); its own table is ignored.
    expect(config?.settings.categories[0]).toMatchObject({ group: '1. Structure', defaultDiscipline: 'STU' });
    expect(config?.settings.disciplines.map((d) => d.code)).toEqual(['STU', 'OT']);
    expect(config?.settings.locations.location1).toEqual(['Phase 1']);
    expect(await asSystem(testApp.app.get<ProjectConfigReader>(PROJECT_CONFIG)).getProjectConfig('not-a-uuid')).toBeNull();
  });

  it('applies a later file: header, review days, replaced Lists and the last synced time', async () => {
    const registry = asSystem(testApp.app.get(ProjectRegistry));
    const { id } = await registry.registerFromFile(uploaded('i999', lists('Phase 1')));
    const at = new Date('2026-11-17T08:00:00Z');
    await registry.applyImported(id, {
      header: { ...header, name: 'Tower One (renamed)', reviewDays: { rev0: 10, resubmission: 5 } },
      lists: lists('Phase 2'),
      templateVersion: 'unified-v1',
      at,
    });
    await registry.applyImported(id, { header: null, lists: null, templateVersion: null, at });
    const config = await asSystem(testApp.app.get<ProjectConfigReader>(PROJECT_CONFIG)).getProjectConfig(id);
    expect(config).toMatchObject({ name: 'Tower One (renamed)' });
    expect(config?.settings).toMatchObject({ reviewDaysRev0: 10, reviewDaysResubmission: 5 });
    expect(config?.settings.locations.location1).toEqual(['Phase 2']);
    const row = await db.prisma.project.findUniqueOrThrow({ where: { id } });
    expect(row.lastSyncedAt).toEqual(at);
    expect(await db.prisma.referenceSet.count({ where: { projectId: id } })).toBe(1);
    expect(await db.prisma.templateVersion.count()).toBe(1);
  });

  it('says who may see a project: admins any, members only when it is ACTIVE', async () => {
    const registry = asSystem(testApp.app.get(ProjectRegistry));
    const { id } = await registry.registerFromFile(uploaded('i999'));
    // A new project is ACTIVE at once (18 Dec 2026); a PENDING one can only be left over from before.
    await db.prisma.project.update({ where: { id }, data: { status: 'PENDING' } });
    const user = await db.prisma.user.create({
      data: { email: 'm@innovogroup.com', name: 'M', role: 'ENGINEER', passwordHash: 'x' },
    });
    await db.prisma.projectMember.create({ data: { projectId: id, userId: user.id } });
    expect(await registry.canSee({ id: user.id, role: 'ADMIN' }, id)).toBe(true);
    expect(await registry.canSee({ id: user.id, role: 'ENGINEER' }, id)).toBe(false);
    await db.prisma.project.update({ where: { id }, data: { status: 'ACTIVE' } });
    expect(await registry.canSee({ id: user.id, role: 'ENGINEER' }, id)).toBe(true);
    expect(await registry.canSee({ id: user.id, role: 'ADMIN' }, 'not-a-uuid')).toBe(false);
  });
});
