import { CommitImportSchema } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import { accepted, formFile, param, readBody, readForm, type HandlerContext } from '../context';
import { MockProblem } from '../problem';
import { analyseUpload } from '../sync/analyse';
import { commitImport } from '../sync/import-commit';
import { deleteSourceFile, undoImport } from '../sync/undo';

/** One-step import (D30) and the admin controls of D31. */

const base = '*/api/projects/:projectId';

const postImportsAnalyse = (ctx: HandlerContext) =>
  http.post('*/api/imports/analyse', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'sync:run');
      const file = formFile(await readForm(request));
      const bytes = new Uint8Array(await file.arrayBuffer());
      return HttpResponse.json(await analyseUpload(ctx, user, file.name, bytes));
    }),
  );

const postImportsByUploadIdCommit = (ctx: HandlerContext) =>
  http.post('*/api/imports/:uploadId/commit', ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'sync:run');
      const input = await readBody(request, CommitImportSchema);
      const outcome = await commitImport(ctx, user, param(params, 'uploadId'), input);
      if (outcome.rejection !== null) {
        const { code, message } = outcome.rejection;
        throw new MockProblem('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code }]);
      }
      return accepted(outcome.run);
    }),
  );

const postUndo = (ctx: HandlerContext) =>
  http.post(`${base}/sync-runs/:runId/undo`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:manage');
      return HttpResponse.json(await undoImport(ctx, project, param(params, 'runId')));
    }),
  );

const deleteSourceFileRoute = (ctx: HandlerContext) =>
  http.delete(`${base}/source-files/:fileId`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'sync:manage');
      await deleteSourceFile(ctx, project, param(params, 'fileId'));
      return new HttpResponse(null, { status: 204 });
    }),
  );

export function importsHandlers(ctx: HandlerContext) {
  return [
    postImportsAnalyse(ctx),
    postImportsByUploadIdCommit(ctx),
    postUndo(ctx),
    deleteSourceFileRoute(ctx),
  ];
}
