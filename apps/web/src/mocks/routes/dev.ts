import { DemoConfigSchema } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { readBody, type HandlerContext } from '../context';
import { devToolsEnabled } from '../config';
import { DEMO_ACCOUNTS } from '../users';
import { appConfig } from './session';

const getDemoAccounts = (ctx: HandlerContext) =>
  http.get('*/api/dev/demo-accounts', () =>
    ctx.respond(async () =>
      HttpResponse.json(
        DEMO_ACCOUNTS.map(({ name, email, role, password }) => ({ name, email, role, password })),
      ),
    ),
  );

const postConfig = (ctx: HandlerContext) =>
  http.post('*/api/dev/config', ({ request }) =>
    ctx.respond(async () => {
      const { allowLogEdits } = await readBody(request, DemoConfigSchema);
      await ctx.db.setConfigOverride(allowLogEdits);
      return HttpResponse.json(await appConfig(ctx));
    }),
  );

const postResetDemoData = (ctx: HandlerContext) =>
  http.post('*/api/dev/reset-demo-data', () =>
    ctx.respond(async () => {
      await ctx.db.reset();
      await ctx.reseed();
      return HttpResponse.json({ status: 'ok' });
    }),
  );

/**
 * Demo-only helpers (demo logins, kill switch, reset). They exist only in the browser mock and only outside production
 * builds; the real backend never has `/api/dev/*` routes or any user-impersonation header (docs/api section 15).
 */
export function devHandlers(ctx: HandlerContext) {
  return devToolsEnabled() ? [getDemoAccounts(ctx), postConfig(ctx), postResetDemoData(ctx)] : [];
}
