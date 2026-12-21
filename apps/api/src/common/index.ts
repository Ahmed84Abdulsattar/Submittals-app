/** Public API of the shared HTTP layer (the only file other modules import from `common`). */
export { CommonModule } from './common.module';
export { COMMON_OPTIONS, type CommonOptions } from './options';
export { configureApp, JSON_BODY_LIMIT } from './http/configure-app';
export { Auth, Authenticated, Public, RequirePermission } from './auth/decorators';
export {
  HEALTH_PROBES,
  PROJECT_ACCESS,
  SESSION_STORE,
  type HealthProbe,
  type ProjectAccess,
  type ProjectAccessStatus,
  type SessionRecord,
  type SessionStore,
  type SessionUser,
} from './auth/ports';
export type { RequestAuth } from './auth/request-auth';
export {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
  SessionCookies,
  cookieNames,
  sha256,
  type CookieNames,
} from './auth/session-cookie';
export { LOGGER, createLogger } from './logging/logger';
export { PinoNestLogger } from './logging/nest-logger';
export { Readiness } from './http/health.controller';
export { FixedWindowLimiter, loginRateLimit } from './auth/login-rate-limit';
export {
  ProblemException,
  conflict,
  forbidden,
  notFound,
  unauthenticated,
} from './problem/problem.exception';
export { domainProblem } from './problem/domain-problem';
export { toProblem } from './problem/to-problem';
export { ZodBody, ZodQuery, type QueryParser } from './validation/zod-pipes';
/** D68: the concurrency caps of the heavy portfolio routes and of the Excel exports. */
export {
  EXPORT_GATE,
  ExcelExportRoute,
  ExportGateInterceptor,
  HeavyRoute,
  HeavyRouteInterceptor,
  PORTFOLIO_GATE,
} from './http/heavy-route';
export { ConcurrencyGate, GateFullError } from './http/concurrency-gate';
