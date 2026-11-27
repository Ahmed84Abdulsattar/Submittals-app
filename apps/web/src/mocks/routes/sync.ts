import {
  ConfirmLegacyMappingSchema,
  LegacyUploadFieldsSchema,
  TriggerSyncSchema,
  UnifiedUploadFieldsSchema,
  uploadQueryFromParams,
  rowWarningQueryFromParams,
  skippedRowQueryFromParams,
  syncRunQueryFromParams,
  type LogType,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import { accepted, formFile, param, readBody, readForm, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import type { StoredUser } from '../stored';
import { omit } from '../omit';
import { MockProblem, fieldProblems, notFound } from '../problem';
import { confirmRun, rejectRun, triggerSync } from '../sync/decisions';
import { syncLegacyFile } from '../sync/legacy';
import { dropUpload, loadUpload, syncLegacyGeneric } from '../sync/legacy-generic';
import { syncUnifiedFile, type SyncOutcome } from '../sync/service';

function dryRunOf(request: Request): boolean {
  const query = uploadQueryFromParams(new URL(request.url).searchParams);
  if (!query.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
  return query.data.dryRun === true;
}

function logTypeField(form: FormData): LogType | null {
  const raw = form.get('logType');
  const fields = UnifiedUploadFieldsSchema.safeParse(
    raw === null || raw === '' ? {} : { logType: raw },
  );
  if (!fields.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(fields.error));
  return fields.data.logType ?? null;
}

/** A rejected file is a 422 with the rejection code in `errors[]`; the same bytes again answer 200 with the old run. */
function answer(outcome: SyncOutcome): Response {
  if (outcome.rejection !== null) {
    const { code, message } = outcome.rejection;
    throw new MockProblem('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code }]);
  }
  return outcome.reused ? HttpResponse.json(outcome.run) : accepted(outcome.run);
}

async function uploadUnified(
  ctx: HandlerContext,
  request: Request,
  user: StoredUser,
  projectId: string | null,
): Promise<Response> {
  const form = await readForm(request);
  const file = formFile(form);
  const outcome = await syncUnifiedFile(ctx, {
    user,
    projectId,
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
    logType: logTypeField(form),
    dryRun: dryRunOf(request),
    trigger: 'UPLOAD',
    origin: 'UPLOAD',
    forceRun: false,
  });
  return answer(outcome);
}

const base = '*/api/projects/:projectId';

const getProjectsByProjectIdSourceFiles = (ctx: HandlerContext) =>
  http.get(`${base}/source-files`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:read');
      const files = await ctx.db.all(project.id, 'files');
      return HttpResponse.json({
        items: files.map((f) => omit(f, 'contentHash', 'replacesFileId')),
      });
    }),
  );

const getProjectsByProjectIdSyncRuns = (ctx: HandlerContext) =>
  http.get(`${base}/sync-runs`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:read');
      const query = syncRunQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const runs = (await ctx.db.all(project.id, 'runs'))
        .filter((r) => query.data.fileId === undefined || r.fileId === query.data.fileId)
        .filter(
          (r) =>
            query.data.status === undefined ||
            query.data.status.length === 0 ||
            query.data.status.includes(r.status),
        )
        .reverse();
      return HttpResponse.json(paginate(runs, query.data.page, query.data.pageSize));
    }),
  );

const getProjectsByProjectIdSyncRunsByRunId = (ctx: HandlerContext) =>
  http.get(`${base}/sync-runs/:runId`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:read');
      const run = (await ctx.db.all(project.id, 'runs')).find(
        (r) => r.id === param(params, 'runId'),
      );
      if (run === undefined) throw notFound(`Sync run "${param(params, 'runId')}"`);
      return HttpResponse.json(run);
    }),
  );

const getProjectsByProjectIdSyncRunsByRunIdSkipped = (ctx: HandlerContext) =>
  http.get(`${base}/sync-runs/:runId/skipped`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:read');
      const query = skippedRowQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const runId = param(params, 'runId');
      if (!(await ctx.db.all(project.id, 'runs')).some((r) => r.id === runId))
        throw notFound(`Sync run "${runId}"`);
      const rows = (await ctx.db.all(project.id, 'skipped'))
        .filter((s) => s.syncRunId === runId)
        .filter(
          (s) =>
            query.data.reason === undefined ||
            query.data.reason.length === 0 ||
            query.data.reason.includes(s.reason),
        );
      return HttpResponse.json(paginate(rows, query.data.page, query.data.pageSize));
    }),
  );

const getProjectsByProjectIdRowWarnings = (ctx: HandlerContext) =>
  http.get(`${base}/row-warnings`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:read');
      const query = rowWarningQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const runs = await ctx.db.all(project.id, 'runs');
      // Without a run id: the newest run of each file.
      const latest = new Set([...new Map(runs.map((r) => [r.fileId, r.id])).values()]);
      const rows = (await ctx.db.all(project.id, 'warnings'))
        .filter((w) =>
          query.data.syncRunId === undefined
            ? latest.has(w.syncRunId)
            : w.syncRunId === query.data.syncRunId,
        )
        .filter((w) => query.data.logType === undefined || w.logType === query.data.logType)
        .filter(
          (w) =>
            query.data.code === undefined ||
            query.data.code.length === 0 ||
            query.data.code.includes(w.code),
        );
      return HttpResponse.json(paginate(rows, query.data.page, query.data.pageSize));
    }),
  );

const postProjectsByProjectIdSync = (ctx: HandlerContext) =>
  http.post(`${base}/sync`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:run');
      const input = await readBody(request, TriggerSyncSchema);
      return accepted(await triggerSync(ctx, project, input.logType));
    }),
  );

const postProjectsByProjectIdSyncRunsByRunIdConfirm = (ctx: HandlerContext) =>
  http.post(`${base}/sync-runs/:runId/confirm`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'sync:run');
      return HttpResponse.json(await confirmRun(ctx, user, project, param(params, 'runId')));
    }),
  );

const postProjectsByProjectIdSyncRunsByRunIdReject = (ctx: HandlerContext) =>
  http.post(`${base}/sync-runs/:runId/reject`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'sync:run');
      return HttpResponse.json(await rejectRun(ctx, user, project, param(params, 'runId')));
    }),
  );

const postProjectsByProjectIdSourceFilesUpload = (ctx: HandlerContext) =>
  http.post(`${base}/source-files/upload`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'sync:run');
      return uploadUnified(ctx, request, user, project.id);
    }),
  );

const postSourceFilesUpload = (ctx: HandlerContext) =>
  http.post('*/api/source-files/upload', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'sync:run');
      return uploadUnified(ctx, request, user, null);
    }),
  );

const postProjectsByProjectIdLegacyFiles = (ctx: HandlerContext) =>
  http.post(`${base}/legacy-files`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'legacy:import');
      const form = await readForm(request);
      const file = formFile(form);
      const fields = LegacyUploadFieldsSchema.safeParse({
        logType: form.get('logType'),
        ...(form.get('profileId') ? { profileId: form.get('profileId') } : {}),
        ...(form.get('replacesFileId') ? { replacesFileId: form.get('replacesFileId') } : {}),
      });
      if (!fields.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(fields.error));
      const common = {
        fileName: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
        logType: fields.data.logType,
        replacesFileId: fields.data.replacesFileId ?? null,
        dryRun: dryRunOf(request),
      };
      if (fields.data.profileId === undefined) {
        // No registered profile: detect the layout (D23); 200 with the detection when a mapping is needed.
        const generic = await syncLegacyGeneric(ctx, project, { ...common, mapping: null });
        return generic.kind === 'mapping-required'
          ? HttpResponse.json(generic.body)
          : answer(generic.outcome);
      }
      return answer(
        await syncLegacyFile(ctx, project, { ...common, profileId: fields.data.profileId }),
      );
    }),
  );

const postProjectsByProjectIdLegacyMapping = (ctx: HandlerContext) =>
  http.post(`${base}/legacy-mapping`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'legacy:import');
      const input = await readBody(request, ConfirmLegacyMappingSchema);
      const { upload, bytes } = await loadUpload(ctx, project, input.uploadId);
      if (upload.logType !== input.logType)
        throw new MockProblem('VALIDATION_FAILED', 'The log type differs from the upload.', [
          { path: 'logType', message: 'Does not match the upload.' },
        ]);
      const generic = await syncLegacyGeneric(ctx, project, {
        fileName: upload.fileName,
        bytes,
        logType: input.logType,
        replacesFileId: input.replacesFileId ?? upload.replacesFileId,
        dryRun: false,
        mapping: {
          sheet: input.sheet,
          headerRow: input.headerRow,
          logType: input.logType,
          columns: input.columns,
        },
      });
      if (generic.kind === 'mapping-required')
        throw new MockProblem('VALIDATION_FAILED', 'The mapping is incomplete.', [
          {
            path: 'columns',
            message: 'The mapping is incomplete.',
            code: 'LEGACY_MAPPING_INVALID',
          },
        ]);
      await dropUpload(ctx, project, input.uploadId);
      return answer(generic.outcome);
    }),
  );

export function syncHandlers(ctx: HandlerContext) {
  return [
    getProjectsByProjectIdSourceFiles(ctx),
    getProjectsByProjectIdSyncRuns(ctx),
    getProjectsByProjectIdSyncRunsByRunId(ctx),
    getProjectsByProjectIdSyncRunsByRunIdSkipped(ctx),
    getProjectsByProjectIdRowWarnings(ctx),
    postProjectsByProjectIdSync(ctx),
    postProjectsByProjectIdSyncRunsByRunIdConfirm(ctx),
    postProjectsByProjectIdSyncRunsByRunIdReject(ctx),
    postProjectsByProjectIdSourceFilesUpload(ctx),
    postSourceFilesUpload(ctx),
    postProjectsByProjectIdLegacyFiles(ctx),
    postProjectsByProjectIdLegacyMapping(ctx),
  ];
}
