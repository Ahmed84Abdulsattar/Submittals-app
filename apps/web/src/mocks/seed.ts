import type { Issue, LogType } from '@innovo/contracts';
import type { HandlerContext } from './context';
import { createCorrection } from './model/corrections';
import { closeMonth } from './model/snapshots';
import { loadProjectData } from './model/project-data';
import {
  DEMO_ISSUES,
  DEMO_PROJECTS,
  demoFileName,
  demoWorkbook,
  type DemoProject,
} from './seed-data';
import { syncUnifiedFile } from './sync/service';
import { demoLessons } from './seed-lessons';
import { seedIdeas } from './seed-ideas';
import { loadUser } from './users';
import { canvasAvailable } from './images/renditions';
import { placeholderPhoto } from './images/placeholder';
import { storeProjectImage } from './model/project-image';

/** The month-end reports closed in the demo data (ended months before the demo "today"). */
export const DEMO_CLOSED_MONTHS = ['2026-08', '2026-09'] as const;

async function load(
  ctx: HandlerContext,
  project: DemoProject,
  logType: LogType,
  edit?: Parameters<typeof demoWorkbook>[2],
) {
  return syncUnifiedFile(ctx, {
    projectId: null,
    fileName: demoFileName(project, logType),
    bytes: demoWorkbook(project, logType, edit),
    logType: null,
    dryRun: false,
    trigger: 'SCHEDULE',
    origin: 'SHAREPOINT',
    forceRun: false,
  });
}

async function activate(ctx: HandlerContext, project: DemoProject): Promise<void> {
  if (project.members.length === 0) return;
  const stored = (await ctx.db.projects()).find((p) => p.code === project.code);
  if (stored !== undefined)
    await ctx.db.saveProject({ ...stored, status: 'ACTIVE', memberIds: [...project.members] });
}

/**
 * A Technical Manager correction that a later Excel version contradicts: the correction stays in effect and shows up
 * as a conflict for the Technical Manager to decide (ADR-0012). Lives in the Palm Court project.
 */
async function seedConflict(ctx: HandlerContext, project: DemoProject): Promise<void> {
  const stored = (await ctx.db.projects()).find((p) => p.code === project.code);
  if (stored === undefined) return;
  const rows = await ctx.db.all(stored.id, 'rows');
  const target = rows.find((r) => r.data.logType === 'MS' && r.data.remarks !== null) ?? rows[0];
  if (target === undefined) return;
  await createCorrection(ctx, await loadUser(ctx.db, 'u-tm'), stored.id, target, {
    field: 'remarks',
    value: 'Corrected in the app: consultant reply was filed under the wrong Rev.',
    reason: 'Remarks column carried the reply of another submittal.',
  });
  const ref = target.data.submittalRef;
  await syncUnifiedFile(ctx, {
    projectId: stored.id,
    fileName: demoFileName(project, 'MS'),
    logType: 'MS',
    dryRun: false,
    trigger: 'SCHEDULE',
    origin: 'SHAREPOINT',
    forceRun: false,
    bytes: demoWorkbook(project, 'MS', (list) =>
      list.map((row) =>
        row.fields.submittalRef === ref && row.fields.rev === target.data.rev
          ? { ...row, fields: { ...row.fields, remarks: 'Edited in Excel after the correction' } }
          : row,
      ),
    ),
  });
}

/** Company-wide issues (D46): seeded once; they name the first demo project (ADR-0017 A1), still shown to everyone. */
async function seedIssues(ctx: HandlerContext): Promise<void> {
  const first = (await ctx.db.projects())[0];
  const issues: Issue[] = DEMO_ISSUES.map((issue) => ({ ...issue, projectIds: first ? [first.id] : [], id: ctx.newId() }));
  await ctx.db.saveIssues(issues);
}

/** Company-wide lessons learned (D46): approved ones of the demo admin, and one for every step of the review (ADR-0022). */
async function seedLessons(ctx: HandlerContext): Promise<void> {
  const people = Object.fromEntries(
    (await ctx.db.users()).map((user) => [user.id, { id: user.id, name: user.name }]),
  );
  await ctx.db.saveLessons(demoLessons(people, ctx.nowIso(), ctx.newId));
}

/** Generated placeholder photos (no real photos in git), stored through the upload rules; full size in a browser. */
async function seedPhoto(ctx: HandlerContext, project: DemoProject): Promise<void> {
  const stored = (await ctx.db.projects()).find((p) => p.code === project.code);
  if (stored === undefined || project.photo === undefined) return;
  const [width, height] = canvasAvailable() ? [1600, 900] : [320, 180];
  const png = await placeholderPhoto(width, height, project.photo);
  if (png !== null)
    await storeProjectImage(
      ctx,
      stored,
      new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
    );
}

async function closeDemoMonths(ctx: HandlerContext, project: DemoProject): Promise<void> {
  const stored = (await ctx.db.projects()).find((p) => p.code === project.code);
  if (stored === undefined) return;
  const user = await loadUser(ctx.db, 'u-admin');
  for (const month of DEMO_CLOSED_MONTHS) {
    const data = await loadProjectData(ctx.db, stored);
    const existing = await ctx.db.all(stored.id, 'snapshots');
    const added = closeMonth({ ctx, user, data, existing, month, trigger: 'CLOSE', reason: null });
    await ctx.db.save(stored.id, 'snapshots', [...existing, ...added]);
  }
}

/**
 * Fills an empty store with the demo projects (docs/04): the importer fixtures go through the same sync path as a
 * real upload, so the demo data has real warnings, rows, runs and files. Runs once per store; reset-demo-data seeds again.
 */
export async function seedDemoData(ctx: HandlerContext): Promise<void> {
  for (const project of DEMO_PROJECTS) {
    for (const logType of project.logs) await load(ctx, project, logType);
    await activate(ctx, project);
  }
  await seedLessons(ctx);
  await seedIdeas(ctx);
  for (const project of DEMO_PROJECTS) await seedPhoto(ctx, project);
  const [first, , palm] = DEMO_PROJECTS;
  await seedIssues(ctx);
  if (first !== undefined) await closeDemoMonths(ctx, first);
  if (palm !== undefined) await seedConflict(ctx, palm);
  await ctx.db.markSeeded();
}
