import { describe, expect, it } from 'vitest';
import { ADMIN, ENGINEER, buildWorld, type World } from './importing.fixture';
import { legacyMsWorkbook, msWorkbook, upload } from './workbooks.fixture';

async function projectWithData(w: World, code = 'i200') {
  const project = w.projects.add(code);
  await w.sync.execute(upload(msWorkbook(code), { projectId: project.id }));
  return project;
}

describe('holds: a file that looks dangerous waits for a decision', () => {
  it('holds MANY_ROWS_REMOVED, applies nothing, announces the hold; confirming applies it as parsed (and is idempotent)', async () => {
    const w = buildWorld();
    const project = await projectWithData(w);
    w.projects.members.set(ENGINEER.userId ?? '', new Set([project.id]));
    const held = await w.sync.execute(upload(msWorkbook('i200', 14), { projectId: project.id, actor: ENGINEER }));
    expect(held.run.status).toBe('NEEDS_CONFIRMATION');
    expect(held.run.holds.map((h) => h.code)).toEqual(['MANY_ROWS_REMOVED']);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect(w.bus.names()).toEqual(['LogSynced', 'SyncHeld']);
    const file = [...w.files.files.values()].find((f) => f.id === held.run.fileId);
    expect(file).toMatchObject({ status: 'PENDING' });

    const confirmed = await w.decide.confirm(ENGINEER, project.id, held.run.id);
    expect(confirmed.status).toMatch(/SUCCEEDED/);
    expect(confirmed.id).toBe(held.run.id);
    expect(confirmed.counts.removed).toBe(37);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(14);
    expect((await w.decide.confirm(ENGINEER, project.id, held.run.id)).id).toBe(held.run.id);
    expect(w.audit.entries.map((e) => e.action)).toEqual(['sync.hold.confirmed']);
    expect(w.audit.entries[0]).toMatchObject({ actorId: ENGINEER.userId, runId: held.run.id, detail: { holds: 'MANY_ROWS_REMOVED', removed: 37 } });
    expect(w.rows.applyCalls).toBe(2);
    expect([...w.files.files.values()].filter((f) => f.status === 'ACTIVE').map((f) => f.id)).toEqual([held.run.fileId]);
  });

  it('rejecting discards the run and keeps the data; a discarded run cannot be confirmed (409)', async () => {
    const w = buildWorld();
    const project = await projectWithData(w);
    const held = await w.sync.execute(upload(msWorkbook('i200', 5), { projectId: project.id }));
    const rejected = await w.decide.reject(ADMIN, project.id, held.run.id);
    expect(rejected.status).toBe('DISCARDED');
    expect(w.audit.entries.map((e) => e.action)).toEqual(['sync.hold.rejected']);
    expect((await w.decide.reject(ADMIN, project.id, held.run.id)).status).toBe('DISCARDED');
    await expect(w.decide.confirm(ADMIN, project.id, held.run.id)).rejects.toMatchObject({ code: 'SYNC_RUN_NOT_HELD' });
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
  });

  it('a newer version discards a run that was still waiting (ADR-0008 A1)', async () => {
    const w = buildWorld();
    const project = await projectWithData(w);
    const held = await w.sync.execute(upload(msWorkbook('i200', 10), { projectId: project.id }));
    const fixed = await w.sync.execute(upload(msWorkbook('i200', 50), { projectId: project.id }));
    expect(fixed.run.status).toMatch(/SUCCEEDED/);
    expect(w.runs.runs.get(held.run.id)?.status).toBe('DISCARDED');
    await expect(w.decide.confirm(ADMIN, project.id, held.run.id)).rejects.toMatchObject({ code: 'SYNC_RUN_NOT_HELD' });
  });

  it('a dry run does not discard a waiting run', async () => {
    const w = buildWorld();
    const project = await projectWithData(w);
    const held = await w.sync.execute(upload(msWorkbook('i200', 10), { projectId: project.id }));
    await w.sync.execute(upload(msWorkbook('i200', 50), { projectId: project.id, dryRun: true }));
    expect(w.runs.runs.get(held.run.id)?.status).toBe('NEEDS_CONFIRMATION');
  });

  it('answers 404 for an unknown run and does not leak a run of another project', async () => {
    const w = buildWorld();
    const a = await projectWithData(w, 'i200');
    const b = w.projects.add('i201');
    await expect(w.decide.confirm(ADMIN, a.id, 'nope')).rejects.toMatchObject({ code: 'SYNC_RUN_NOT_FOUND' });
    const run = [...w.runs.runs.values()][0];
    await expect(w.decide.confirm(ADMIN, b.id, run?.id ?? '')).rejects.toMatchObject({ code: 'SYNC_RUN_NOT_FOUND' });
  });
});

describe('legacy logs and the switch to the unified file (ADR-0011)', () => {
  it('imports a legacy log through the chosen profile, then holds the first unified file as LEGACY_SWITCH', async () => {
    const w = buildWorld();
    const legacy = legacyMsWorkbook();
    const project = w.projects.add(legacy.projectCode);
    const imported = await w.sync.execute(
      upload(legacy.bytes, { projectId: project.id, origin: 'LEGACY_UPLOAD', legacy: { profileId: legacy.profileId, replacesFileId: null, mapping: null } }),
    );
    expect(imported.run).toMatchObject({ source: 'LEGACY', status: expect.stringMatching(/SUCCEEDED/) });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(2);

    const held = await w.sync.execute(upload(msWorkbook(legacy.projectCode), { projectId: project.id }));
    expect(held.run.status).toBe('NEEDS_CONFIRMATION');
    expect(held.run.holds).toMatchObject([{ code: 'LEGACY_SWITCH', legacyRowsToRetire: 2 }]);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(0);

    await expect(w.decide.confirm(ENGINEER, project.id, held.run.id)).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
    const confirmed = await w.decide.confirm(ADMIN, project.id, held.run.id);
    expect(confirmed.status).toMatch(/SUCCEEDED/);
    expect(w.rows.live(project.id, 'LEGACY')).toBe(0);
    expect(w.audit.entries.map((e) => e.action)).toEqual(['sync.hold.confirmed', 'legacy.switched']);
    expect(w.audit.entries[1]?.detail).toMatchObject({ logType: 'MS', legacyRowsRetired: 2 });
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect([...w.files.files.values()].filter((f) => f.source === 'LEGACY').map((f) => f.status)).toEqual(['SUPERSEDED']);
  });

  it('rejecting the switch keeps the legacy data live', async () => {
    const w = buildWorld();
    const legacy = legacyMsWorkbook();
    const project = w.projects.add(legacy.projectCode);
    await w.sync.execute(upload(legacy.bytes, { projectId: project.id, origin: 'LEGACY_UPLOAD', legacy: { profileId: legacy.profileId, replacesFileId: null, mapping: null } }));
    const held = await w.sync.execute(upload(msWorkbook(legacy.projectCode), { projectId: project.id }));
    await w.decide.reject(ADMIN, project.id, held.run.id);
    expect(w.rows.live(project.id, 'LEGACY')).toBe(2);
  });

  it('refuses a legacy upload once the log switched, rejects another project profile, and requires the log type to match', async () => {
    const w = buildWorld();
    const legacy = legacyMsWorkbook();
    const project = w.projects.add(legacy.projectCode);
    const other = w.projects.add('i999');
    const asLegacy = { origin: 'LEGACY_UPLOAD' as const, legacy: { profileId: legacy.profileId, replacesFileId: null, mapping: null } };
    const wrongProject = await w.sync.execute(upload(legacy.bytes, { projectId: other.id, ...asLegacy }));
    expect(wrongProject.rejection?.code).toBe('PROJECT_CODE_MISMATCH');
    await expect(w.sync.execute(upload(legacy.bytes, { projectId: project.id, logType: 'SD', ...asLegacy }))).rejects.toMatchObject({
      code: 'LEGACY_PROFILE_LOG_MISMATCH',
    });
    await w.sync.execute(upload(msWorkbook(legacy.projectCode), { projectId: project.id }));
    await expect(w.sync.execute(upload(legacy.bytes, { projectId: project.id, ...asLegacy }))).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_REFUSED' });
  });
});
