/**
 * Runs the web app's own mock seed (the same sync path as a real upload) in Node with an in-memory store and writes the
 * resulting sample data as JSON for the standalone interactive demo. Bundled and run by ../build.mjs.
 * Nothing here computes a KPI: the demo computes them in the browser with @innovo/domain.
 */
import { writeFileSync } from 'node:fs';
import { MockDb } from '@/mocks/db';
import { createContext } from '@/mocks/context';
import { seedDemoData } from '@/mocks/seed';
import type { Store } from '@/mocks/store';
import { settingsOf } from '@/mocks/model/project-data';
import { viewRows } from '@/mocks/model/rows';
import { loadProjectData } from '@/mocks/model/project-data';
import { refFor, varyProject } from './vary';

const REPORT_DATE = '2026-10-19';
const NOW = new Date(`${REPORT_DATE}T09:00:00.000Z`);

function memoryStore(): Store {
  const map = new Map<string, unknown>();
  return {
    get: async (key) => map.get(key),
    set: async (key, value) => {
      map.set(key, value);
    },
    delete: async (key) => {
      map.delete(key);
    },
    clear: async () => map.clear(),
  };
}

let counter = 0;
const newId = (): string => {
  counter += 1;
  return `id-${counter.toString(36).padStart(5, '0')}`;
};

async function main(out: string): Promise<void> {
  const db = new MockDb(memoryStore());
  const ctx = createContext({ db, now: () => NOW, newId, seed: seedDemoData });
  await ctx.ready();
  const projects = [];
  const stored = await db.projects();
  for (const project of stored) {
    const data = await loadProjectData(db, project);
    const views = viewRows(data, REPORT_DATE).filter((v) => v.stored.removedAt === null);
    const runs = await db.all(project.id, 'runs');
    const snapshots = await db.all(project.id, 'snapshots');
    const reviewRows = await db.all(project.id, 'reviewRows');
    const settings = settingsOf(project);
    const rows = varyProject(project.code, views.map((v) => ({
      id: v.stored.id,
      data: v.effective.row,
      warnings: [...v.stored.warnings],
      corrected: v.inEffect.length > 0,
      corrections: v.inEffect.map((c) => ({
        field: c.field,
        excelValue: c.excelValue,
        correctedValue: c.correctedValue,
        reason: c.reason,
        status: c.status,
      })),
    })), settings, REPORT_DATE);
    projects.push({
      id: project.id,
      code: project.code,
      name: project.name,
      client: project.client ?? null,
      consultant: project.consultant ?? null,
      status: project.status,
      rejectionTarget: project.rejectionTarget,
      reviewDays: { rev0: project.reviewDaysRev0, resubmission: project.reviewDaysResubmission },
      settings,
      mainContractor: project.mainContractor ?? null,
      lastSyncedAt: project.lastSyncedAt,
      files: data.files.map((f) => ({
        id: f.id,
        fileName: f.fileName,
        logType: f.logType,
        status: f.status,
        origin: f.origin,
        source: f.source,
        path: f.path,
        templateVersion: f.templateVersion,
        lastModified: f.lastModified,
        uploadedAt: f.uploadedAt ?? null,
      })),
      runs: runs.map((r) => ({ ...r })),
      reviewRows: reviewRows.map((r) => ({ ...r, ref: refFor(project.code, r.ref) })),
      photo: null,
      closedMonths: [...new Set(snapshots.map((s) => s.snapshot.month))].sort(),
      rows,
    });
  }
  const users = (await db.users()).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    projectIds: stored.filter((p) => p.memberIds.includes(u.id)).map((p) => p.id),
  }));
  const json = {
    reportDate: REPORT_DATE,
    generatedFrom: 'apps/web/src/mocks/seed.ts',
    projects,
    issues: await db.issues(),
    lessons: await db.lessons(),
    users,
  };
  writeFileSync(out, JSON.stringify(json));
}

const out = process.argv[2];
if (out === undefined) throw new TypeError('usage: export-seed <out.json>');
main(out).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
