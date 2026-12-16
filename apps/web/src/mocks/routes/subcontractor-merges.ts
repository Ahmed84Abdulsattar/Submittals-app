import {
  CreateSubcontractorMergeSchema,
  UndoSubcontractorMergeSchema,
  type SubcontractorMerge,
} from '@innovo/contracts';
import { planSubcontractorMerge } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { requirePermission, userRef } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { aliasesOf } from '../model/project-data';
import { notFound } from '../problem';

const base = '*/api/subcontractor-merges';

async function admin(ctx: HandlerContext, request: Request) {
  const user = await ctx.caller(request);
  requirePermission(user, 'subcontractors:merge');
  return user;
}

const getMerges = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      await admin(ctx, request);
      return HttpResponse.json({ items: await ctx.db.subcontractorMerges() });
    }),
  );

const postMerge = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await admin(ctx, request);
      const { from, into, reason } = await readBody(request, CreateSubcontractorMergeSchema);
      const merges = await ctx.db.subcontractorMerges();
      const alias = planSubcontractorMerge(aliasesOf(merges), from, into);
      const merge: SubcontractorMerge = {
        id: ctx.newId(),
        from: { key: alias.fromKey, name: from },
        into: { key: alias.toKey, name: alias.toName },
        reason,
        mergedBy: userRef(user),
        mergedAt: ctx.nowIso(),
      };
      await ctx.db.saveSubcontractorMerges([merge, ...merges]);
      return created(merge);
    }),
  );

const undoMerge = (ctx: HandlerContext) =>
  http.post(`${base}/:mergeId/undo`, ({ request, params }) =>
    ctx.respond(async () => {
      await admin(ctx, request);
      await readBody(request, UndoSubcontractorMergeSchema);
      const id = param(params, 'mergeId');
      const merges = await ctx.db.subcontractorMerges();
      if (!merges.some((m) => m.id === id)) throw notFound('This merge');
      await ctx.db.saveSubcontractorMerges(merges.filter((m) => m.id !== id));
      return new HttpResponse(null, { status: 204 });
    }),
  );

/** Subcontractor names merged by hand (ADR-0015 A2): company-wide, admins only. */
export const subcontractorMergeHandlers = (ctx: HandlerContext) => [getMerges(ctx), postMerge(ctx), undoMerge(ctx)];
