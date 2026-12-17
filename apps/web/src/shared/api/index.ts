/**
 * The ONLY door to the API (CONTRIBUTING.md 4.6b). Feature hooks import from here; nothing else calls fetch.
 * Owner from F2: api-engineer.
 */
export type { ApiClient } from './api-client';
export { apiMode, isMockMode, parseApiMode, type ApiMode } from './config';
export { createApiClient } from './create-api-client';
export {
  ApiError,
  busyMessageOf,
  InvalidConfigError,
  isApiUnreachable,
  isServiceBusy,
  MockApiUnavailableError,
  NotImplementedError,
  SERVICE_BUSY_MESSAGE,
} from './errors';
export { queryKeys } from './query-keys';
export { ApiProvider, useApiClient } from './api-provider';
export { SessionEndedToast } from './session-ended-toast';
export { useHealth } from './use-health';
export { useSingleMutation } from './use-single-mutation';
export { useInvalidateProject } from './use-invalidate-project';
