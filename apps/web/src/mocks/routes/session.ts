import { CORRECTABLE_FIELDS } from '@innovo/domain';
import type { AppConfig } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { toMe } from '../auth';
import type { HandlerContext } from '../context';
import { allowedEmailDomain } from '../users';

export async function appConfig(ctx: HandlerContext): Promise<AppConfig> {
  return {
    allowLogEdits: await ctx.allowLogEdits(),
    // As the mock's SharePoint status says: off.
    sharepointConfigured: false,
    allowedEmailDomain,
    correctableFields: {
      SD: [...CORRECTABLE_FIELDS.SD],
      MS: [...CORRECTABLE_FIELDS.MS],
      AB: [...CORRECTABLE_FIELDS.AB],
    },
  };
}

/** Health, configuration and the current user. The mock-only helpers are in `dev.ts`. */
export function sessionHandlers(ctx: HandlerContext) {
  return [
    http.get('*/api/health', () =>
      ctx.respond(async () => {
        await ctx.db.ping();
        return HttpResponse.json({ status: 'ok' });
      }),
    ),

    http.get('*/api/app-config', () =>
      ctx.respond(async () => HttpResponse.json(await appConfig(ctx))),
    ),

    http.get('*/api/me', ({ request }) =>
      ctx.respond(async () =>
        HttpResponse.json(toMe(await ctx.caller(request), await ctx.db.projects())),
      ),
    ),
  ];
}
