import type { SharePointStatus } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import type { HandlerContext } from '../context';
import { conflict } from '../problem';

const SWITCHED_OFF = 'SharePoint sync is switched off on this server (SHAREPOINT_ENABLED=false)';

/** The mock has no SharePoint: the connection is always off, so the admin panel shows its "disabled" state. */
const status: SharePointStatus = {
  enabled: false,
  auth: null,
  signIn: { state: 'NOT_REQUIRED', challenge: null },
  account: null,
  lastPollAt: null,
  health: null,
  folders: [],
};

/** SharePoint connection (admin). */
export function integrationHandlers(ctx: HandlerContext) {
  const admin = async (request: Request) => {
    requirePermission(await ctx.caller(request), 'users:manage');
  };
  return [
    http.get('*/api/integrations/sharepoint', ({ request }) =>
      ctx.respond(async () => {
        await admin(request);
        return HttpResponse.json(status);
      }),
    ),
    http.post('*/api/integrations/sharepoint/sign-in', ({ request }) =>
      ctx.respond(async () => {
        await admin(request);
        throw conflict(SWITCHED_OFF, 'SHAREPOINT_DISABLED');
      }),
    ),
    http.post('*/api/integrations/sharepoint/poll', ({ request }) =>
      ctx.respond(async () => {
        await admin(request);
        throw conflict(SWITCHED_OFF, 'SHAREPOINT_DISABLED');
      }),
    ),
  ];
}
