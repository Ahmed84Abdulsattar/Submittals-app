import {
  SharePointPollResponseSchema,
  SharePointSignInResponseSchema,
  SharePointStatusSchema,
} from '../integration';
import type { Endpoint } from './types';

export const INTEGRATIONS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/integrations/sharepoint',
    tag: 'Integrations',
    summary: 'SharePoint connection status',
    access: 'users:manage',
    response: SharePointStatusSchema,
  },
  {
    method: 'post',
    path: '/integrations/sharepoint/sign-in',
    tag: 'Integrations',
    summary: 'Start the SharePoint device-code sign-in',
    access: 'users:manage',
    response: SharePointSignInResponseSchema,
    status: 201,
  },
  {
    method: 'post',
    path: '/integrations/sharepoint/poll',
    tag: 'Integrations',
    summary: 'Poll the SharePoint folders now',
    access: 'users:manage',
    response: SharePointPollResponseSchema,
    status: 202,
  },
];
