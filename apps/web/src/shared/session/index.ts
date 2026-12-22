/**
 * The signed-in user and what they may do. Any feature may use it (it lives in shared/).
 *   useMe()            -> { me, isLoading, unauthenticated, error }
 *   useCan(permission) -> boolean, to hide or disable admin / Technical Manager only controls
 *   usePermissions()   -> { isLoading, can(permission) } (same data, for screens that need several checks)
 *   can(me, permission) -> the same check on a `me` you already have
 *   useLogout()        -> mutation: ends the session and goes to /login
 *   useToday()         -> the business day (YYYY-MM-DD) in the server's business time zone
 */
export { AuthGate } from './auth-gate';
export { can, useCan } from './permissions';
export { usePermissions } from './use-permissions';
export type { Permissions } from './use-permissions';
export { CHANGE_PASSWORD_PATH, LOGIN_PATH, isAppRoute, isAuthRoute, isBareRoute, safeNextPath } from './routes';
export { sessionMessages } from './messages';
export { isUnauthenticated, useMe } from './use-me';
export { useLogout } from './use-logout';
export { dayIn, useToday } from './use-today';
export { useAppConfig } from './use-app-config';
