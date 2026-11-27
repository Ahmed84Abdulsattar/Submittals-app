import {
  ReviewDecisionRequestSchema,
  fileQueryFromParams,
  reviewRowQueryFromParams,
  type FileAction,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import { param, readBody, type HandlerContext } from '../context';
import { MockProblem, fieldProblems } from '../problem';
import type { StoredUser } from '../stored';
import { findFile, performAction, previewAction } from '../sync/file-actions';
import { fileDetail, importAttention, listFiles } from '../sync/file-list';
import { decideRows, listReviewRows } from '../sync/review-decisions';

/** Import area v2 (D32 to D35): the Files table and detail, their actions, rows to review and the Import hub. */

async function admin(ctx: HandlerContext, request: Request): Promise<StoredUser> {
  const user = await ctx.caller(request);
  requirePermission(user, 'sync:manage');
  return user;
}

function parsed<T>(
  result:
    { success: true; data: T } | { success: false; error: Parameters<typeof fieldProblems>[0] },
): T {
  if (!result.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(result.error));
  return result.data;
}

const getFiles = (ctx: HandlerContext) =>
  http.get('*/api/files', ({ request }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const query = parsed(fileQueryFromParams(new URL(request.url).searchParams));
      return HttpResponse.json(await listFiles(ctx, user, query));
    }),
  );

const getFile = (ctx: HandlerContext) =>
  http.get('*/api/files/:fileId', ({ request, params }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      return HttpResponse.json(
        await fileDetail(ctx, await findFile(ctx, user, param(params, 'fileId'))),
      );
    }),
  );

const preview = (ctx: HandlerContext, segment: string, action: FileAction) =>
  http.get(`*/api/files/:fileId/${segment}/preview`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const target = await findFile(ctx, user, param(params, 'fileId'));
      return HttpResponse.json(await previewAction(ctx, target, action));
    }),
  );

const act = (ctx: HandlerContext, action: FileAction, verb: 'post' | 'delete', path: string) =>
  http[verb](path, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const target = await findFile(ctx, user, param(params, 'fileId'));
      return HttpResponse.json(await performAction(ctx, target, action));
    }),
  );

const getFileReviewRows = (ctx: HandlerContext) =>
  http.get('*/api/files/:fileId/review-rows', ({ request, params }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const query = parsed(reviewRowQueryFromParams(new URL(request.url).searchParams));
      const fileId = param(params, 'fileId');
      return HttpResponse.json(await listReviewRows(ctx, user, { ...query, fileId }));
    }),
  );

const getReviewRows = (ctx: HandlerContext) =>
  http.get('*/api/review-rows', ({ request }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const query = parsed(reviewRowQueryFromParams(new URL(request.url).searchParams));
      return HttpResponse.json(await listReviewRows(ctx, user, query));
    }),
  );

const postDecisions = (ctx: HandlerContext) =>
  http.post('*/api/review-rows/decisions', ({ request }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const body = await readBody(request, ReviewDecisionRequestSchema);
      return HttpResponse.json(await decideRows(ctx, user, body));
    }),
  );

const getAttention = (ctx: HandlerContext) =>
  http.get('*/api/imports/attention', ({ request }) =>
    ctx.respond(async () =>
      HttpResponse.json(await importAttention(ctx, await admin(ctx, request))),
    ),
  );

export function filesHandlers(ctx: HandlerContext) {
  return [
    getFiles(ctx),
    getFile(ctx),
    preview(ctx, 'undo', 'UNDO'),
    preview(ctx, 'reuse', 'REUSE'),
    preview(ctx, 'delete', 'DELETE'),
    act(ctx, 'UNDO', 'post', '*/api/files/:fileId/undo'),
    act(ctx, 'REUSE', 'post', '*/api/files/:fileId/reuse'),
    act(ctx, 'DELETE', 'delete', '*/api/files/:fileId'),
    getFileReviewRows(ctx),
    getReviewRows(ctx),
    postDecisions(ctx),
    getAttention(ctx),
  ];
}
